// 答题出题器：根据百科、公演、大事年表数据随机生成四选一单选题。
// 同一个 seed 生成的题目和选项顺序完全相同（用于刷新页面后恢复同一套题）。
import { personalInfo, memberInfo, stages as baikeStages, awards } from '@/data/baike'
import { getStageCodeLabel, isKnownStageCode } from '@/utils/stageMeta'

export const QUESTION_COUNT = 5

export const SOURCE_LABELS = {
  baike: '小周百科',
  stage: '公演',
  event: '大事年表'
}

// ===== 随机数：以日期为种子，保证同一天结果一致 =====
const hashString = (str) => {
  let h = 1779033703 ^ str.length
  for (let i = 0; i < str.length; i += 1) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353)
    h = (h << 13) | (h >>> 19)
  }
  return h >>> 0
}

const mulberry32 = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = seed
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

const shuffle = (arr, rng) => {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

const pick = (arr, rng) => arr[Math.floor(rng() * arr.length)]

// ===== 日期工具 =====
// 各种格式 → { y, m, d }
const parseDate = (raw) => {
  const match = String(raw ?? '').match(/(\d{4})[-.]?(\d{2})[-.]?(\d{2})/)
  if (!match) return null
  return { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) }
}

const formatDot = ({ y, m, d }) => `${y}.${String(m).padStart(2, '0')}.${String(d).padStart(2, '0')}`
const formatCN = ({ y, m, d }) => `${y}年${m}月${d}日`

const shiftDays = ({ y, m, d }, days) => {
  const t = new Date(Date.UTC(y, m - 1, d + days))
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() }
}

// 正确日期 + 前后 1~3 天中的 3 个作干扰项，如 2023.08.18 / 08.17 / 08.19 / 08.20
const dateOptions = (date, rng) => {
  const offsets = shuffle([-3, -2, -1, 1, 2, 3], rng).slice(0, 3)
  return {
    answer: formatDot(date),
    distractors: offsets.map(o => formatDot(shiftDays(date, o)))
  }
}

// 数字类：正确值 + 附近的 3 个值（不超过 max；附近不够 3 个时向另一侧多取）
const numberOptions = (value, rng, format, spread = 5, max = Infinity) => {
  const pool = []
  for (let o = -spread; o <= spread; o += 1) {
    const v = value + o
    if (o !== 0 && v > 0 && v <= max) pool.push(v)
  }
  for (let v = value - spread - 1; pool.length < 3 && v > 0; v -= 1) pool.push(v)
  return {
    answer: format(value),
    distractors: shuffle(pool, rng).slice(0, 3).map(format)
  }
}

// 从候选里挑 3 个与正确答案不同的干扰项；不够 3 个返回 null（该题不出）
const pickDistractors = (answer, candidates, rng) => {
  const unique = [...new Set(candidates.filter(c => c && c !== answer))]
  return unique.length >= 3 ? shuffle(unique, rng).slice(0, 3) : null
}

const getInfo = (list, key) => (list.find(([k]) => k === key) || [])[1]

// ===== 题目候选：每个候选是 (rng) => 题目 | null =====
const baikeCandidates = () => {
  const list = []

  const dateFact = (key, question, explain) => {
    const date = parseDate(getInfo(memberInfo, key) ?? getInfo(personalInfo, key))
    if (!date) return
    list.push({
      key: `baike_${key}`,
      build: (rng) => ({ question, ...dateOptions(date, rng), explain: explain(date) })
    })
  }
  dateFact('生日', '周童玥的生日是哪一天？', d => `周童玥的生日是 ${formatCN(d)}。`)
  dateFact('加入时间', '周童玥加入 SNH48 的时间是？', d => `周童玥于 ${formatCN(d)} 加入 SNH48。`)
  dateFact('升格时间', '周童玥升格为 Team SII 正式成员的时间是？', d => `周童玥于 ${formatCN(d)} 升格，当日在 S 队公演中宣布。`)

  const choiceFact = (key, question, pool) => {
    const answer = getInfo(personalInfo, key) ?? getInfo(memberInfo, key)
    if (!answer || answer === '-') return
    list.push({
      key: `baike_${key}`,
      build: (rng) => {
        const distractors = pickDistractors(answer, pool, rng)
        return distractors && { question, answer, distractors, explain: `${key}：${answer}。` }
      }
    })
  }
  choiceFact('星座', '周童玥的星座是？', ['白羊座', '金牛座', '双子座', '巨蟹座', '狮子座', '处女座', '天秤座', '天蝎座', '射手座', '摩羯座', '水瓶座', '双鱼座'])
  choiceFact('出生地', '周童玥的出生地是？', ['中国 江苏', '中国 浙江', '中国 上海', '中国 安徽', '中国 山东', '中国 湖南', '中国 四川', '中国 广东'])
  choiceFact('加入所属', '周童玥是 SNH48 第几期生？', ['SNH48 十五期生', 'SNH48 十六期生', 'SNH48 十七期生', 'SNH48 十八期生', 'SNH48 十九期生'])
  choiceFact('应援色', '周童玥的应援色是？', ['💛 黄色', '💙 蓝色', '💜 紫色', '💗 粉色', '💚 绿色', '❤️ 红色'])

  const height = parseInt(getInfo(personalInfo, '身高'), 10)
  if (height) {
    list.push({
      key: 'baike_身高',
      build: (rng) => ({
        question: '周童玥的身高是？',
        ...numberOptions(height, rng, v => `${v} cm`, 4),
        explain: `周童玥的身高是 ${height} cm。`
      })
    })
  }

  // quiz: false 的排名不出题
  awards.filter(award => award.quiz !== false).forEach(award => {
    const rank = parseInt(String(award.rank).replace(/\D/g, ''), 10)
    if (!rank) return
    list.push({
      key: `baike_award_${award.year}`,
      build: (rng) => ({
        question: `周童玥在 ${award.year} 年 ${award.title}中获得第几名？`,
        ...numberOptions(rank, rng, v => `第 ${v} 名`, 3, 48), // 年度青春盛典只排到第 48 名
        explain: `${award.year} 年 ${award.title}：第 ${rank} 名${award.note ? `（${award.note}）` : ''}。`
      })
    })
  })

  // 公演经历：给出公演，选参加时间段（进行中的公演显示为「至今」）
  const periodLabel = (period) => String(period).trim().replace(/-\s*$/, '- 至今')
  const periods = baikeStages.map(s => periodLabel(s.period))
  baikeStages.forEach(stage => {
    const answer = periodLabel(stage.period)
    list.push({
      key: `baike_stage_${stage.name}`,
      build: (rng) => {
        const distractors = pickDistractors(answer, periods, rng)
        return distractors && {
          question: `周童玥参加 ${stage.name} 的时间段是？`,
          answer,
          distractors,
          explain: `${stage.name}：${answer}。`
        }
      }
    })
  })

  return list
}

const stageCandidates = (rawStages) => {
  // 只用已结束、计入场次、公演代码已知的正式公演
  const ended = rawStages
    .filter(s => s.is_end === true && s.is_stage === true && parseInt(s.session, 10) > 0)
    .filter(s => isKnownStageCode(s.stage_code) && s.stage_code !== 'SP')
    .sort((a, b) => parseInt(a.session, 10) - parseInt(b.session, 10))
  if (!ended.length) return []

  const list = []
  const codeLabels = [...new Set(ended.map(s => getStageCodeLabel(s.stage_code)))]

  // 第 N 场属于哪套公演
  list.push({
    key: 'stage_code_of_session',
    build: (rng) => {
      const stage = pick(ended, rng)
      const answer = getStageCodeLabel(stage.stage_code)
      const distractors = pickDistractors(answer, codeLabels, rng)
      const date = parseDate(stage.date)
      return distractors && {
        question: `周童玥的第 ${stage.session} 场公演，演出的是哪一套公演？`,
        answer: `《${answer}》`,
        distractors: distractors.map(d => `《${d}》`),
        explain: `第 ${stage.session} 场公演${date ? `（${formatCN(date)}）` : ''}是《${answer}》。`
      }
    }
  })

  // 里程碑场次的日期
  const milestones = ended.filter(s => {
    const n = parseInt(s.session, 10)
    return n === 1 || n % 50 === 0
  })
  milestones.forEach(stage => {
    const date = parseDate(stage.date)
    if (!date) return
    list.push({
      key: `stage_milestone_${stage.session}`,
      build: (rng) => ({
        question: `周童玥的第 ${stage.session} 场公演是在哪一天？`,
        ...dateOptions(date, rng),
        explain: `第 ${stage.session} 场公演于 ${formatCN(date)} 演出《${getStageCodeLabel(stage.stage_code)}》。`
      })
    })
  })

  // 每套公演的常规 Unit：该公演中表演超过 10 次的 regular unit（一套公演可能有多个）
  // 只统计 Team SII 公演、1&1 公演、新生公演（不含 Team X 等客串的公演）
  const UNIT_STAGE_TYPES = new Set(['Team SII', '11', '新生', 'New Members'])
  const REGULAR_UNIT_MIN_TIMES = 10
  const regularByCode = new Map()
  ended.filter(stage => UNIT_STAGE_TYPES.has(String(stage.type || '').trim())).forEach(stage => {
    const units = Array.isArray(stage.unit) ? stage.unit : []
    units.filter(u => u?.type === 'regular' && u.name).forEach(u => {
      if (!regularByCode.has(stage.stage_code)) regularByCode.set(stage.stage_code, new Map())
      const counts = regularByCode.get(stage.stage_code)
      counts.set(u.name, (counts.get(u.name) || 0) + 1)
    })
  })
  const allUnitNames = [...new Set([...regularByCode.values()].flatMap(counts => [...counts.keys()]))]
  regularByCode.forEach((counts, code) => {
    const regularUnits = [...counts.entries()]
      .filter(([, times]) => times > REGULAR_UNIT_MIN_TIMES)
      .sort((a, b) => b[1] - a[1])
      .map(([name]) => name)
    if (!regularUnits.length) return
    const label = getStageCodeLabel(code)
    // 干扰项排除她在这套公演里表演过的所有 Unit，避免出现多个“看似正确”的选项
    const pool = allUnitNames.filter(name => !counts.has(name))
    const multiple = regularUnits.length > 1
    list.push({
      key: `stage_unit_${code}`,
      build: (rng) => {
        const answer = pick(regularUnits, rng)
        const distractors = pickDistractors(answer, pool, rng)
        return distractors && {
          question: multiple
            ? `以下哪一个是周童玥在《${label}》公演中的常规 Unit？`
            : `周童玥在《${label}》公演中的常规 Unit 是？`,
          answer: `《${answer}》`,
          distractors: distractors.map(d => `《${d}》`),
          explain: `周童玥在《${label}》中的常规 Unit 是${regularUnits.map(n => `《${n}》`).join('、')}（表演超过 ${REGULAR_UNIT_MIN_TIMES} 次）。`
        }
      }
    })
  })

  return list
}

const eventCandidates = (rawEvents) => {
  const events = rawEvents
    .map(e => ({ ...e, parsed: parseDate(e.date), title: String(e.title || '').trim() }))
    .filter(e => e.parsed && e.title)
  if (events.length < 4) return []

  const list = []
  events.forEach(event => {
    // 某件事发生在哪天
    list.push({
      key: `event_date_${event.id}`,
      build: (rng) => ({
        question: `「${event.title}」是在哪一天？`,
        ...dateOptions(event.parsed, rng),
        explain: `${formatCN(event.parsed)}：${event.title}。`
      })
    })
    // 某天发生了什么（同一天有多件事时不出，避免多个正确答案）
    const sameDay = events.filter(e => e.date === event.date)
    if (sameDay.length === 1) {
      list.push({
        key: `event_title_${event.id}`,
        build: (rng) => {
          const distractors = pickDistractors(event.title, events.filter(e => e.date !== event.date).map(e => e.title), rng)
          return distractors && {
            question: `${formatCN(event.parsed)}，发生了以下哪件事？`,
            answer: event.title,
            distractors,
            explain: `${formatCN(event.parsed)}：${event.title}。`
          }
        }
      })
    }
  })
  return list
}

// ===== 出题 =====
// 每个来源先出一题（保证覆盖百科 / 公演 / 大事年表），剩下的从所有候选中随机补足
export const createSeed = () => Math.random().toString(36).slice(2, 10)

export const generateQuiz = ({ seed, stages = [], events = [] }) => {
  const rng = mulberry32(hashString(`zty-quiz-${seed}`))

  // 接口返回顺序可能不同，先按 id 排序保证各访客一致
  const byId = (a, b) => Number(a.id) - Number(b.id)
  const groups = {
    baike: shuffle(baikeCandidates(), rng),
    stage: shuffle(stageCandidates([...stages].sort(byId)), rng),
    event: shuffle(eventCandidates([...events].sort(byId)), rng)
  }

  const order = []
  shuffle(Object.keys(groups), rng).forEach(source => {
    if (groups[source].length) order.push({ source, candidate: groups[source].shift() })
  })
  const rest = shuffle(
    Object.entries(groups).flatMap(([source, list]) => list.map(candidate => ({ source, candidate }))),
    rng
  )
  order.push(...rest)

  const questions = []
  for (const { source, candidate } of order) {
    if (questions.length >= QUESTION_COUNT) break
    const q = candidate.build(rng)
    if (!q) continue
    const options = shuffle([q.answer, ...q.distractors], rng)
    questions.push({
      key: candidate.key,
      source,
      question: q.question,
      options,
      answerIndex: options.indexOf(q.answer),
      explain: q.explain
    })
  }
  return questions
}
