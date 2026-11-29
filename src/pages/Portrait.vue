<script setup>
import { computed, nextTick, onMounted, ref } from 'vue'
import PageHeader from '@/components/PageHeader.vue'
import Modal from '@/components/Modal.vue'
import { useApi, API_BASE } from '@/composables/fetch'
import { useIsMobile } from '@/composables/useIsMobile'

const { isMobile } = useIsMobile()
const { apiFetch } = useApi()

const portraitRows = ref([])
const isLoading = ref(true)
const loadError = ref(false)

// ===== 分类 =====
const KABESHA = 'kabesha'

// tag 统一小写去空格；没有 tag 的旧数据都是公式照，按 kabesha 处理
const normalizeTag = (tag) => String(tag ?? '').trim().toLowerCase()
const isKabesha = (row) => {
  const tag = normalizeTag(row.tag)
  return !tag || tag === KABESHA
}

// 宣传照子分类（按此顺序展示；未列出的 tag 归入「其它」放最后）
const promoTagLabels = {
  stage: '公演',
  ep: 'EP',
  vs: '综艺',
  sport: '运动会'
}
const OTHER_TAG = '__other__'

const getPromoTagLabel = (tag) => promoTagLabels[tag] || '其它'

// ===== 工具 =====
const toYearMonth = (ym) => Number(String(ym ?? '').trim()) || 0

const formatYearMonth = (ym) => {
  const n = toYearMonth(ym)
  if (!n) return ''
  return `${Math.floor(n / 100)}年${n % 100}月`
}

// 公式照：沿用原有官网图片地址
const portraitWebsite = (verCode) => {
  if (verCode === '-') {
    return 'https://www.snh48.com/images/member/'
  }
  return `https://snh48-group-member-girls-gsz-1301155593.cos.ap-shanghai.myqcloud.com/SNH48_GROUP_MEMBER_GIRLS_GSZ/image/snh48/${verCode}/`
}

// 单条记录 → 照片列表
const buildPhotos = (row) => {
  const ymLabel = formatYearMonth(row.ver_yearmonth)

  if (isKabesha(row)) {
    const base = portraitWebsite(row.ver_code)
    return [
      { src: `${base}zp_10290.jpg`, caption: '剧场公式照' },
      ...[1, 2, 3, 4].map(i => ({
        src: `${base}gs4_10290_${i}.jpg`,
        caption: `官网公式照 (${i})`
      }))
    ]
  }

  // 其它 tag：由后端按 ver_code 提供
  return [{
    src: `${API_BASE}/img/${encodeURIComponent(row.ver_code)}.jpg`,
    caption: '' // 宣传照的标签在弹框中按顺序编号，见 modalPhotos
  }]
}

// 同一分类下，相同 name 合并为一栏；栏内按 ver_yearmonth 降序，栏之间按最新的 ver_yearmonth 降序
const groupByName = (rows) => {
  const map = new Map()
  rows.forEach(row => {
    const name = String(row.name || '').trim() || '未命名'
    if (!map.has(name)) map.set(name, [])
    map.get(name).push(row)
  })

  return [...map.entries()]
    .map(([name, items]) => {
      const sorted = [...items].sort((a, b) => toYearMonth(b.ver_yearmonth) - toYearMonth(a.ver_yearmonth))
      const latest = formatYearMonth(sorted[0].ver_yearmonth)
      const earliest = formatYearMonth(sorted[sorted.length - 1].ver_yearmonth)
      const photos = sorted.flatMap(buildPhotos)
      return {
        key: `${sorted[0].tag}_${name}`,
        name,
        latestYm: toYearMonth(sorted[0].ver_yearmonth),
        dateLabel: latest === earliest ? latest : `${earliest} – ${latest}`,
        photos
      }
    })
    .sort((a, b) => b.latestYm - a.latestYm)
}

const kabeshaEntries = computed(() => {
  const entries = groupByName(portraitRows.value.filter(isKabesha))
  // 最新一期标记为「当前」
  return entries.map((entry, index) => ({ ...entry, isCurrent: index === 0 }))
})

const promoGroups = computed(() => {
  const byTag = new Map()
  portraitRows.value
    .filter(row => !isKabesha(row))
    .forEach(row => {
      const tag = promoTagLabels[normalizeTag(row.tag)] ? normalizeTag(row.tag) : OTHER_TAG
      if (!byTag.has(tag)) byTag.set(tag, [])
      byTag.get(tag).push(row)
    })

  const order = [...Object.keys(promoTagLabels), OTHER_TAG]
  return order
    .filter(tag => byTag.has(tag))
    .map(tag => ({
      tag,
      label: tag === OTHER_TAG ? '其它' : getPromoTagLabel(tag),
      entries: groupByName(byTag.get(tag))
    }))
})

const promoCount = computed(() => promoGroups.value.reduce((sum, g) => sum + g.entries.length, 0))

// ===== 显示范围切换：全部 / 公式照 / 宣传照 =====
const scopeOptions = [
  { key: 'all', label: '全部' },
  { key: 'kabesha', label: '公式照' },
  { key: 'promo', label: '宣传照' }
]
const activeScope = ref('all')
const showKabesha = computed(() => activeScope.value !== 'promo' && kabeshaEntries.value.length > 0)
const showPromo = computed(() => activeScope.value !== 'kabesha' && promoGroups.value.length > 0)

// ===== 加载失败的图片（如后端未核查返回 404）不显示 =====
const failedImgs = ref({})
const markFailed = (src) => {
  failedImgs.value[src] = true
}
const visiblePhotos = (entry) => entry.photos.filter(photo => !failedImgs.value[photo.src])
const getThumb = (entry) => visiblePhotos(entry)[0]?.src || ''

// ===== 弹框 =====
const showModal = ref(false)
const activeEntry = ref(null)
// 公式照保留原有标签；宣传照一组多张时从 1 开始编号（按实际显示的照片编号，跳过加载失败的）
const modalPhotos = computed(() => {
  if (!activeEntry.value) return []
  const photos = visiblePhotos(activeEntry.value)
  return photos.map((photo, index) => ({
    ...photo,
    caption: photo.caption || (photos.length > 1 ? `宣传照 (${index + 1})` : '宣传照')
  }))
})

// 电脑端弹框宽度随照片数变化：照片少时弹框收窄、每张略大，避免两侧大片留白。
// 5 张一行时约 1600px；单列宽度 = 照片数对应的宽度
const MODAL_COL_WIDTH = { 1: 460, 2: 400, 3: 360, 4: 320, 5: 300 }
const MODAL_GAP = 12
const MODAL_PADDING = 48 // Modal 左右 padding 合计
const modalCols = computed(() => Math.min(Math.max(modalPhotos.value.length, 1), 5))
const modalWidth = computed(() => {
  const cols = modalCols.value
  return `${cols * MODAL_COL_WIDTH[cols] + (cols - 1) * MODAL_GAP + MODAL_PADDING}px`
})

// 记录每张图的宽高比，电脑端据此限制卡片宽度，保证照片高度不超出弹框（无需上下滚动）
const DEFAULT_RATIO = 2 / 3
const imgRatios = ref({})
const recordRatio = (src, event) => {
  const { naturalWidth, naturalHeight } = event.target
  if (naturalWidth && naturalHeight) {
    imgRatios.value[src] = naturalWidth / naturalHeight
  }
}

const sliderRef = ref(null)
const slideIndex = ref(0)

const openEntry = async (entry) => {
  activeEntry.value = entry
  slideIndex.value = 0
  showModal.value = true
  await nextTick()
  if (sliderRef.value) sliderRef.value.scrollLeft = 0
}

const updateSlideIndex = () => {
  const slider = sliderRef.value
  if (!slider || slider.clientWidth === 0) return
  slideIndex.value = Math.round(slider.scrollLeft / slider.clientWidth)
}

const scrollToSlide = (index) => {
  const slider = sliderRef.value
  if (!slider) return
  const safeIndex = Math.max(0, Math.min(index, modalPhotos.value.length - 1))
  slideIndex.value = safeIndex
  slider.scrollTo({ left: slider.clientWidth * safeIndex, behavior: 'smooth' })
}

// ===== 加载 =====
const loadPortraits = async () => {
  isLoading.value = true
  loadError.value = false
  try {
    const { ok, data } = await apiFetch('/portraits')
    if (!ok) {
      loadError.value = true
      return
    }
    portraitRows.value = Array.isArray(data) ? data : []
  } catch (e) {
    console.error('加载失败', e)
    loadError.value = true
  } finally {
    isLoading.value = false
  }
}

onMounted(loadPortraits)
</script>

<template>
  <div class="page">
    <PageHeader
      kicker="Gallery"
      title="图片"
      description="本站收录的周童玥历年公式照，以及她参与的各项活动的宣传照。点击栏目即可查看该栏目下的全部照片。"
    />

    <div class="photo-groups">
      <div v-if="isLoading" class="photo-loading">
        <span class="spinner-border spinner-border-sm me-2"></span>正在加载…
      </div>
      <div v-else-if="loadError" class="photo-loading">❌ 图片数据加载失败</div>
      <div v-else-if="!kabeshaEntries.length && !promoGroups.length" class="photo-loading">暂无图片数据</div>

      <template v-else>
        <div class="scope-filter" role="tablist" aria-label="图片类别">
          <button
            v-for="option in scopeOptions"
            :key="option.key"
            type="button"
            role="tab"
            class="scope-btn"
            :class="{ active: activeScope === option.key }"
            :aria-selected="activeScope === option.key"
            @click="activeScope = option.key"
          >
            {{ option.label }}
          </button>
        </div>

        <div v-if="!showKabesha && !showPromo" class="photo-loading">该类别暂无图片</div>

        <!-- 公式照 -->
        <section v-if="showKabesha">
          <h3 class="group-title">
            <span>公式照</span>
            <span class="group-count">{{ kabeshaEntries.length }}</span>
            <span class="group-note">来源于SNH48官方网站的，周童玥历年公式照。</span>
          </h3>
          <ul class="list-group photo-list mb-3">
            <li v-for="entry in kabeshaEntries" :key="entry.key" class="list-group-item">
              <button type="button" class="photo-row" @click="openEntry(entry)">
                <span class="photo-thumb">
                  <img v-if="getThumb(entry)" :src="getThumb(entry)" :alt="entry.name" loading="lazy" @error="markFailed(getThumb(entry))" />
                  <i v-else class="fa-regular fa-image"></i>
                </span>
                <span class="photo-title-col">
                  <span class="photo-title">
                    <span v-if="entry.isCurrent" class="current-chip">当前</span>{{ entry.name }}
                  </span>
                  <span class="photo-sub">{{ entry.dateLabel }}</span>
                </span>
                <span class="photo-count">{{ visiblePhotos(entry).length }} 张<i class="fa-solid fa-chevron-right ms-2"></i></span>
              </button>
            </li>
          </ul>
        </section>

        <!-- 宣传照：按 tag 分子类 -->
        <section v-if="showPromo">
          <h3 class="group-title">
            <span>宣传照</span>
            <span class="group-count">{{ promoCount }}</span>
            <span class="group-note">来源于SNH48官方微博的，周童玥参与的各项活动的宣传照。</span>
          </h3>
          <div v-for="group in promoGroups" :key="group.tag" class="sub-group">
            <h4 class="sub-group-title">
              <span>{{ group.label }}</span>
              <span class="group-count">{{ group.entries.length }}</span>
            </h4>
            <ul class="list-group photo-list mb-3">
              <li v-for="entry in group.entries" :key="entry.key" class="list-group-item">
                <button type="button" class="photo-row" @click="openEntry(entry)">
                  <span class="photo-thumb">
                    <img v-if="getThumb(entry)" :src="getThumb(entry)" :alt="entry.name" loading="lazy" @error="markFailed(getThumb(entry))" />
                    <i v-else class="fa-regular fa-image"></i>
                  </span>
                  <span class="photo-title-col">
                    <span class="photo-title">{{ entry.name }}</span>
                    <span class="photo-sub">{{ entry.dateLabel }}</span>
                  </span>
                  <span class="photo-count">{{ visiblePhotos(entry).length }} 张<i class="fa-solid fa-chevron-right ms-2"></i></span>
                </button>
              </li>
            </ul>
          </div>
        </section>
      </template>
    </div>

    <!-- 照片弹框：电脑端全部列出，手机端左右滑动 -->
    <Modal
      v-model="showModal"
      :title="activeEntry ? activeEntry.name : ''"
      :show-confirm="false"
      cancel-text="关闭"
      :width="modalWidth"
    >
      <template v-if="activeEntry">
        <div v-if="!modalPhotos.length" class="photo-loading">照片暂不可用</div>

        <div v-else-if="!isMobile" class="modal-grid" :style="{ '--cols': modalCols }">
          <figure
            v-for="photo in modalPhotos"
            :key="photo.src"
            class="photo-card"
            :style="{ '--ar': imgRatios[photo.src] || DEFAULT_RATIO }"
          >
            <img
              :src="photo.src"
              :alt="`${activeEntry.name} ${photo.caption}`"
              loading="lazy"
              @load="recordRatio(photo.src, $event)"
              @error="markFailed(photo.src)"
            />
            <figcaption v-if="photo.caption">{{ photo.caption }}</figcaption>
          </figure>
        </div>

        <div v-else class="slider-shell">
          <div v-if="modalPhotos.length > 1" class="slider-hint">
            <span><i class="fa-solid fa-hand-pointer me-1"></i>左右滑动切换照片</span>
            <span class="slider-counter">{{ slideIndex + 1 }} / {{ modalPhotos.length }}</span>
          </div>

          <div class="slider-stage">
          <button
            v-if="modalPhotos.length > 1"
            type="button"
            class="slider-float slider-float-prev"
            :disabled="slideIndex === 0"
            aria-label="上一张"
            @click="scrollToSlide(slideIndex - 1)"
          >
            <i class="fa-solid fa-chevron-left"></i>
          </button>
          <div ref="sliderRef" class="photo-slider" @scroll="updateSlideIndex">
            <figure v-for="photo in modalPhotos" :key="photo.src" class="photo-card photo-slide">
              <img :src="photo.src" :alt="`${activeEntry.name} ${photo.caption}`" @error="markFailed(photo.src)" />
              <figcaption v-if="photo.caption">{{ photo.caption }}</figcaption>
            </figure>
          </div>
          <button
            v-if="modalPhotos.length > 1"
            type="button"
            class="slider-float slider-float-next"
            :disabled="slideIndex === modalPhotos.length - 1"
            aria-label="下一张"
            @click="scrollToSlide(slideIndex + 1)"
          >
            <i class="fa-solid fa-chevron-right"></i>
          </button>
          </div>

          <div v-if="modalPhotos.length > 1" class="slider-nav">
            <button type="button" class="slider-btn" :disabled="slideIndex === 0" aria-label="上一张" @click="scrollToSlide(slideIndex - 1)">
              <i class="fa-solid fa-chevron-left"></i>
            </button>
            <div class="slider-dots">
              <button
                v-for="(photo, index) in modalPhotos"
                :key="`dot_${photo.src}`"
                type="button"
                class="slider-dot"
                :class="{ active: slideIndex === index }"
                :aria-label="`第 ${index + 1} 张`"
                @click="scrollToSlide(index)"
              ></button>
            </div>
            <button type="button" class="slider-btn" :disabled="slideIndex === modalPhotos.length - 1" aria-label="下一张" @click="scrollToSlide(slideIndex + 1)">
              <i class="fa-solid fa-chevron-right"></i>
            </button>
          </div>
        </div>
      </template>
    </Modal>
  </div>
</template>

<style scoped>
.photo-groups {
  max-width: 1000px;
  margin: 0 auto;
}

.photo-loading {
  text-align: center;
  color: var(--c-text-3);
  padding: 32px 0;
}

/* ===== 类别切换（与大事年表一致） ===== */
.scope-filter {
  display: flex;
  width: fit-content;
  max-width: 100%;
  gap: 4px;
  margin: 8px auto 14px;
  padding: 4px;
  border-radius: 999px;
  background: var(--c-surface-2);
  border: 1px solid var(--c-border);
}

.scope-btn {
  border: none;
  background: transparent;
  padding: 8px 18px;
  border-radius: 999px;
  cursor: pointer;
  font-weight: 700;
  font-size: 14px;
  color: var(--c-text-2);
  transition: background 0.2s ease, color 0.2s ease, box-shadow 0.2s ease;
}

.scope-btn.active {
  background: var(--c-surface);
  color: var(--c-text);
  box-shadow: var(--shadow-sm);
}

/* ===== 分组标题（与 Units 一致） ===== */
.group-title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 10px;
  margin: 22px 0 12px;
  font-size: 20px;
  font-weight: 800;
}

.group-title::before {
  content: '';
  width: 4px;
  height: 20px;
  border-radius: 4px;
  background: var(--c-accent);
}

.group-note {
  font-size: 13px;
  font-weight: 400;
  color: var(--c-text-3);
}

.group-count {
  padding: 1px 10px;
  border-radius: 999px;
  background: var(--c-surface-2);
  color: var(--c-text-2);
  font-size: 13px;
  font-weight: 700;
}

.sub-group {
  margin-left: 14px;
}

.sub-group-title {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 16px 0 10px;
  font-size: 16px;
  font-weight: 700;
  color: var(--c-text-2);
}

/* ===== 列表（与 Units 一致：电脑端一行两个） ===== */
.photo-list {
  gap: 10px;
  --bs-list-group-border-width: 0;
}

@media (min-width: 992px) {
  .photo-list {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .photo-list .list-group-item {
    display: flex;
  }
}

.photo-list .list-group-item {
  padding: 0;
  border: 1px solid var(--c-border) !important;
  border-radius: var(--radius-md) !important;
  background: var(--c-surface);
  box-shadow: var(--shadow-sm);
  overflow: hidden;
  transition: box-shadow 0.2s ease, border-color 0.2s ease;
}

.photo-list .list-group-item:hover {
  border-color: var(--c-border-strong) !important;
  box-shadow: var(--shadow-md);
}

.photo-row {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 16px;
  padding: var(--bs-list-group-item-padding-y, 8px) var(--bs-list-group-item-padding-x, 16px);
  border: none;
  background: transparent;
  text-align: left;
  color: inherit;
  cursor: pointer;
}

.photo-thumb {
  flex-shrink: 0;
  width: 72px;
  height: 96px;
  border-radius: var(--radius-sm, 8px);
  background: var(--c-surface-2);
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  color: var(--c-text-3);
  font-size: 22px;
}

.photo-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: top center;
}

.photo-title-col {
  flex-grow: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
  word-break: break-word;
}

.photo-title {
  font-weight: 600;
  color: var(--c-text);
}

.photo-sub {
  font-size: 13px;
  color: var(--c-text-3);
}

.current-chip {
  display: inline-block;
  margin-right: 6px;
  padding: 1px 8px;
  border-radius: 999px;
  background: var(--c-accent-soft);
  color: var(--c-accent-ink);
  border: 1px solid rgba(242, 183, 5, 0.35);
  font-size: 12px;
  font-weight: 700;
  vertical-align: 1px;
}

.photo-count {
  flex-shrink: 0;
  font-size: 13px;
  font-weight: 700;
  color: var(--c-text-2);
  white-space: nowrap;
}

/* ===== 弹框内照片 ===== */
.photo-card {
  margin: 0;
  overflow: hidden;
  border-radius: 14px;
  background: var(--c-surface-2);
  border: 1px solid var(--c-border);
}

.photo-card img {
  display: block;
  width: 100%;
  height: auto;
}

.photo-card figcaption {
  padding: 8px 10px;
  font-size: 12px;
  font-weight: 700;
  color: var(--c-text-2);
  text-align: center;
}

/* 一行最多 5 张，不满一行时居中 */
.modal-grid {
  --cols: 5;
  --gap: 12px;
  /* 照片最大高度：弹框内容区（最多 70vh，且给标题和底部按钮留出约 240px）减去图片标签的高度 */
  --img-max-h: calc(min(70vh, 100vh - 240px) - 48px);
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: flex-start;
  gap: var(--gap);
}

/* 卡片宽度取「平均分配的列宽」与「最大高度 × 宽高比」中较小者，照片永远不会高过 --img-max-h */
.modal-grid .photo-card {
  flex: 0 0 min(
    calc((100% - (var(--cols) - 1) * var(--gap)) / var(--cols)),
    calc(var(--img-max-h) * var(--ar))
  );
}

.slider-shell {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.photo-slider {
  display: flex;
  overflow-x: auto;
  scroll-snap-type: x mandatory;
  scrollbar-width: none;
  -ms-overflow-style: none;
}

.photo-slider::-webkit-scrollbar {
  display: none;
}

.photo-slide {
  flex: 0 0 100%;
  scroll-snap-align: start;
}

/* 缩小照片高度，保证手机上提示、按钮、标签都在一屏内 */
.photo-slide img {
  height: 46vh;
  height: 46svh;
  object-fit: contain;
}

.slider-hint {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 12px;
  border-radius: 999px;
  background: var(--c-accent-soft);
  color: var(--c-accent-ink);
  font-size: 13px;
  font-weight: 600;
}

.slider-counter {
  font-variant-numeric: tabular-nums;
  font-weight: 800;
}

.slider-stage {
  position: relative;
}

.slider-float {
  position: absolute;
  top: calc(23vh - 18px);
  top: calc(23svh - 18px);
  z-index: 1;
  width: 36px;
  height: 36px;
  border-radius: 999px;
  border: none;
  background: rgba(255, 255, 255, 0.88);
  color: var(--c-text);
  box-shadow: var(--shadow-md);
  transition: opacity 0.2s ease;
}

.slider-float:disabled {
  opacity: 0;
  pointer-events: none;
}

.slider-float-prev {
  left: 8px;
}

.slider-float-next {
  right: 8px;
}

.slider-nav {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
}

.slider-btn {
  width: 34px;
  height: 34px;
  border-radius: 999px;
  border: 1px solid rgba(242, 183, 5, 0.35);
  background: var(--c-surface);
  color: var(--c-accent-ink);
}

.slider-btn:disabled {
  opacity: 0.4;
}

.slider-dots {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 6px;
}

.slider-dot {
  width: 8px;
  height: 8px;
  padding: 0;
  border-radius: 999px;
  border: none;
  background: var(--c-border-strong);
}

.slider-dot.active {
  width: 20px;
  background: var(--c-accent);
}

@media (max-width: 575.98px) {
  /* 手机端备注独占一行，与标题文字左对齐（让出左侧竖条 4px + 间距 10px） */
  .group-title {
    row-gap: 2px;
  }

  .group-note {
    flex-basis: 100%;
    padding-left: 14px;
    font-size: 12px;
    line-height: 1.5;
  }

  .sub-group {
    margin-left: 0;
  }

  .photo-row {
    gap: 12px;
  }

  .photo-thumb {
    width: 60px;
    height: 80px;
  }
}
</style>
