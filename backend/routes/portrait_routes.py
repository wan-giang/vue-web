import hashlib
import json
import logging
import mimetypes
import os
import re
import threading
import time

import requests
from sqlalchemy import func
from flask import send_file
from flask_restx import Resource

from extensions import BASE_DIR, db, ns
from models import Portrait
from schemas import portrait_model


REAL_IMG_BASE_URL = 'https://static.wikia.nocookie.net/akb48/images/'
IMG_CACHE_DIR = os.path.join(BASE_DIR, 'instance', 'img_cache')
# 缓存有效期：过期后再次请求时与原来源比对（测试阶段 10 分钟）
CHECK_INTERVAL_SECONDS = 7 * 24 * 60 * 60
# 浏览器缓存不超过上面的有效期，照片被停用后访客最迟这么久后也看不到
BROWSER_CACHE_SECONDS = 7 * 24 * 60 * 60
UPSTREAM_TIMEOUT = 15

_fetch_lock = threading.Lock()


@ns.route('/portraits')
class PortraitList(Resource):
    @ns.marshal_list_with(portrait_model)
    @ns.doc(security=None)
    def get(self):
        # real_img、is_verified 不对外返回（portrait_model 中没有这两个字段）
        return Portrait.query.all()


def _cache_path(ver_code, real_img):
    """缓存文件名包含 real_img 的哈希：数据库里 real_img 改了会自动重新拉取。"""
    safe_code = re.sub(r'[^A-Za-z0-9_-]', '_', ver_code)
    digest = hashlib.sha1(real_img.encode('utf-8')).hexdigest()[:12]
    ext = os.path.splitext(real_img)[1].lower() or '.jpg'
    return os.path.join(IMG_CACHE_DIR, f'{safe_code}_{digest}{ext}')


class UpstreamError(Exception):
    """原来源暂时拿不到图片（网络错误、403、返回非图片等），不等于图片变了。"""


def _download(real_img):
    url = REAL_IMG_BASE_URL + real_img.lstrip('/')
    try:
        resp = requests.get(url, timeout=UPSTREAM_TIMEOUT, headers={'User-Agent': 'Mozilla/5.0'})
        resp.raise_for_status()
    except requests.RequestException as error:
        raise UpstreamError(str(error)) from error
    content_type = resp.headers.get('Content-Type', '')
    if not content_type.startswith('image/'):
        raise UpstreamError(f'上游返回的不是图片: {content_type}')
    return resp.content


def _sha256(data):
    return hashlib.sha256(data).hexdigest()


def _write_atomic(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp_path = path + '.tmp'
    with open(tmp_path, 'wb') as f:
        f.write(data)
    os.replace(tmp_path, path)  # 原子替换，避免读到写了一半的文件


def _read_meta(path):
    try:
        with open(path + '.meta.json', encoding='utf-8') as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def _write_meta(path, meta):
    _write_atomic(path + '.meta.json', json.dumps(meta, ensure_ascii=False).encode('utf-8'))


def _ensure_cached(portrait, real_img, path):
    """首次拉取；缓存过期后与原来源比对，图片变了则把 is_verified 改为 False。
    调用方需持有 _fetch_lock。"""
    ver_code = portrait.ver_code
    meta = _read_meta(path)

    if not os.path.exists(path) or meta is None:
        data = _download(real_img)
        _write_atomic(path, data)
        _write_meta(path, {'sha256': _sha256(data), 'checked_at': time.time()})
        return

    if time.time() - meta.get('checked_at', 0) < CHECK_INTERVAL_SECONDS:
        return

    try:
        data = _download(real_img)
    except UpstreamError as error:
        # 来源暂时不可用不算变化：继续用缓存，下次请求再试
        logging.warning(f'公式照比对失败，继续使用缓存 {ver_code}: {error}')
        return

    new_hash = _sha256(data)
    if new_hash == meta.get('sha256'):
        meta['checked_at'] = time.time()
        _write_meta(path, meta)
        return

    # 来源图片变了：停用该照片，等待管理员在数据库中把 is_verified 改回 true。
    # 缓存换成新图（管理员确认的就是这张），旧图留作 .old 供对比。
    portrait.is_verified = False
    db.session.commit()
    if os.path.exists(path):
        os.replace(path, path + '.old')
    _write_atomic(path, data)
    _write_meta(path, {
        'sha256': new_hash,
        'checked_at': time.time(),
        'previous_sha256': meta.get('sha256'),
        'changed_at': time.strftime('%Y-%m-%d %H:%M:%S'),
    })
    logging.warning(
        f'公式照来源已变化，is_verified 已设为 false，需人工核查: {ver_code} ({real_img})，'
        f'新图 {path}，旧图 {path}.old'
    )


def _get_portrait(ver_code):
    return (
        Portrait.query
        .filter(Portrait.ver_code == ver_code, func.lower(func.trim(Portrait.tag)) != 'kabesha')
        .first()
    )


def _not_available():
    return {'error': '找不到该照片'}, 404


@ns.route('/img/<string:filename>')
class PortraitImage(Resource):
    @ns.doc(security=None)
    def get(self, filename):
        """按 ver_code 获取公式照（仅 tag 不为 kabesha 且 is_verified 为 true 的条目），如 /img/MX.jpg"""
        ver_code = os.path.splitext(filename)[0]
        portrait = _get_portrait(ver_code)
        real_img = (portrait.real_img or '').strip() if portrait else ''
        # 未核查的照片与不存在的照片返回相同结果，不对外暴露 is_verified 状态
        if not real_img or portrait.is_verified is not True:
            return _not_available()

        path = _cache_path(ver_code, real_img)
        with _fetch_lock:
            try:
                _ensure_cached(portrait, real_img, path)
            except (UpstreamError, OSError) as error:
                logging.error(f'获取公式照失败 {ver_code}: {error}')
                return {'error': '照片获取失败'}, 502

        if portrait.is_verified is not True:
            return _not_available()

        mimetype = mimetypes.guess_type(path)[0] or 'image/jpeg'
        return send_file(path, mimetype=mimetype, max_age=BROWSER_CACHE_SECONDS, conditional=True)
