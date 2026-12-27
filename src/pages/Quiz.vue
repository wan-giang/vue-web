<script setup>
import { computed, onMounted, ref } from 'vue'
import PageHeader from '@/components/PageHeader.vue'
import { useApi } from '@/composables/fetch'
import {
  generateQuiz,
  createSeed,
  SOURCE_LABELS,
  QUESTION_COUNT
} from '@/utils/quizGenerator'

const { apiFetch } = useApi()

const OPTION_LETTERS = ['A', 'B', 'C', 'D']
const STORAGE_KEY = 'zty_quiz_current'
const SHARE_URL = 'https://zty0322.top/#/quiz'

const isLoading = ref(true)
const questions = ref([])
const seed = ref('')
const answers = ref({}) // { 题目序号: 选项序号 }
let quizData = { stages: [], events: [] }

// ===== 当前这套题与作答记录保存在本地，刷新页面不会换题 =====
const saveState = () => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      seed: seed.value,
      keys: questions.value.map(q => q.key),
      answers: answers.value
    }))
  } catch {
    // 隐私模式等无法写入时忽略
  }
}

const readState = () => {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null')
  } catch {
    return null
  }
}

const buildQuiz = (newSeed) => {
  seed.value = newSeed
  questions.value = generateQuiz({ seed: newSeed, ...quizData })
}

// 重新随机出一套题
const newQuiz = () => {
  buildQuiz(createSeed())
  answers.value = {}
  shareTip.value = ''
  saveState()
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

const choose = (qIndex, optionIndex) => {
  if (answers.value[qIndex] !== undefined) return // 每题只能作答一次
  answers.value = { ...answers.value, [qIndex]: optionIndex }
  saveState()
}

const isAnswered = (qIndex) => answers.value[qIndex] !== undefined

const optionState = (q, qIndex, optionIndex) => {
  if (!isAnswered(qIndex)) return ''
  if (optionIndex === q.answerIndex) return 'is-correct'
  if (optionIndex === answers.value[qIndex]) return 'is-wrong'
  return 'is-dim'
}

const answeredCount = computed(() => Object.keys(answers.value).length)
const correctCount = computed(() =>
  questions.value.filter((q, i) => answers.value[i] === q.answerIndex).length
)
const isFinished = computed(() => questions.value.length > 0 && answeredCount.value === questions.value.length)

const resultText = computed(() => {
  const total = questions.value.length
  const score = correctCount.value
  if (score === total) return '全部答对！你一定是资深小星云 💛'
  if (score >= total - 1) return '非常棒！离满分只差一点点～'
  if (score >= Math.ceil(total / 2)) return '还不错！去百科和大事年表里再看看吧～'
  return '再接再厉！可以先逛逛小周百科、公演和大事年表哦～'
})

// ===== 分享成绩：支持系统分享的设备（多为手机）弹出分享面板，否则复制到剪贴板 =====
const shareTip = ref('')

const shareText = computed(() => {
  const marks = questions.value.map((q, i) => (answers.value[i] === q.answerIndex ? '🟨' : '⬜')).join('')
  return `我在「小星云之家」周童玥知识答题中答对了 ${correctCount.value} / ${questions.value.length} 题！\n${marks}\n你也来试试吧 👉 ${SHARE_URL}`
})

const copyText = async (text) => {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text)
    return
  }
  // 旧浏览器 / 非 https 环境的兜底
  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.setAttribute('readonly', '')
  textarea.style.position = 'fixed'
  textarea.style.opacity = '0'
  document.body.appendChild(textarea)
  textarea.select()
  document.execCommand('copy')
  document.body.removeChild(textarea)
}

const shareResult = async () => {
  shareTip.value = ''
  if (navigator.share) {
    try {
      await navigator.share({ title: '周童玥知识答题', text: shareText.value })
      return
    } catch (e) {
      if (e?.name === 'AbortError') return // 用户取消分享
    }
  }
  try {
    await copyText(shareText.value)
    shareTip.value = '成绩已复制，快去粘贴分享吧～'
  } catch {
    shareTip.value = '复制失败，请手动截图分享～'
  }
}

// ===== 加载数据并出题 =====
const loadQuiz = async () => {
  isLoading.value = true
  // 公演、大事年表任一接口失败时，仍可用其余来源出题
  const [stageRes, eventRes] = await Promise.allSettled([apiFetch('/stages'), apiFetch('/events')])
  const getData = (res) => (res.status === 'fulfilled' && res.value.ok && Array.isArray(res.value.data) ? res.value.data : [])
  quizData = { stages: getData(stageRes), events: getData(eventRes) }

  // 有未换掉的上一套题则恢复（数据更新导致题目变化时作废，重新出题）
  const saved = readState()
  if (saved?.seed) {
    buildQuiz(saved.seed)
    if (saved.keys?.join('|') === questions.value.map(q => q.key).join('|')) {
      answers.value = saved.answers || {}
    } else {
      buildQuiz(createSeed())
      answers.value = {}
    }
  } else {
    buildQuiz(createSeed())
  }
  saveState()
  isLoading.value = false
}

onMounted(loadQuiz)
</script>

<template>
  <div class="page">
    <PageHeader
      kicker="Quiz"
      title="知识答题"
      :description="`每次随机出 ${QUESTION_COUNT} 道单选题，题目来自小周百科、公演记录和大事年表。每题只能作答一次，答完后可分享成绩或再来一套。您的作答成绩不会上传到服务器。`"
    />

    <div class="quiz-wrap">
      <div v-if="isLoading" class="quiz-loading">
        <span class="spinner-border spinner-border-sm me-2"></span>正在出题…
      </div>
      <div v-else-if="!questions.length" class="quiz-loading">题目暂时生成失败，请稍后再试</div>

      <template v-else>
        <div class="quiz-status surface">
          <span><i class="fa-solid fa-circle-question me-2"></i>本套题目</span>
          <span class="quiz-progress">已答 {{ answeredCount }} / {{ questions.length }}</span>
        </div>

        <ol class="quiz-list">
          <li v-for="(q, qIndex) in questions" :key="q.key" class="quiz-card surface">
            <div class="quiz-head">
              <span class="quiz-no">第 {{ qIndex + 1 }} 题</span>
              <span class="quiz-source">{{ SOURCE_LABELS[q.source] }}</span>
            </div>
            <p class="quiz-question">{{ q.question }}</p>

            <div class="quiz-options">
              <button
                v-for="(option, optionIndex) in q.options"
                :key="option"
                type="button"
                class="quiz-option"
                :class="optionState(q, qIndex, optionIndex)"
                :disabled="isAnswered(qIndex)"
                @click="choose(qIndex, optionIndex)"
              >
                <span class="option-letter">{{ OPTION_LETTERS[optionIndex] }}</span>
                <span class="option-text">{{ option }}</span>
                <i v-if="optionState(q, qIndex, optionIndex) === 'is-correct'" class="fa-solid fa-check option-mark"></i>
                <i v-else-if="optionState(q, qIndex, optionIndex) === 'is-wrong'" class="fa-solid fa-xmark option-mark"></i>
              </button>
            </div>

            <p v-if="isAnswered(qIndex)" class="quiz-explain" :class="answers[qIndex] === q.answerIndex ? 'ok' : 'ng'">
              <strong>{{ answers[qIndex] === q.answerIndex ? '回答正确！' : `回答错误，正确答案是 ${OPTION_LETTERS[q.answerIndex]}。` }}</strong>
              {{ q.explain }}
            </p>
          </li>
        </ol>

        <section v-if="isFinished" class="quiz-result surface">
          <div class="result-label">今日得分</div>
          <div class="result-score">{{ correctCount }}<span> / {{ questions.length }}</span></div>
          <p class="result-text">{{ resultText }}</p>
          <div class="result-actions">
            <button type="button" class="btn btn-primary" @click="shareResult">
              <i class="fa-solid fa-share-nodes me-1"></i>分享成绩
            </button>
            <button type="button" class="btn btn-outline-dark" @click="newQuiz">
              <i class="fa-solid fa-rotate-right me-1"></i>再来 {{ QUESTION_COUNT }} 题
            </button>
          </div>
          <p v-if="shareTip" class="result-note" role="status">{{ shareTip }}</p>
        </section>
      </template>
    </div>
  </div>
</template>

<style scoped>
.quiz-wrap {
  max-width: 760px;
  margin: 0 auto;
}

.quiz-loading {
  text-align: center;
  color: var(--c-text-3);
  padding: 32px 0;
}

.quiz-status {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  padding: 12px 18px;
  margin-bottom: 16px;
  font-size: 14px;
  font-weight: 600;
  color: var(--c-text-2);
}

.quiz-progress {
  padding: 2px 12px;
  border-radius: 999px;
  background: var(--c-accent-soft);
  color: var(--c-accent-ink);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.quiz-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.quiz-card {
  padding: 20px;
}

.quiz-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}

.quiz-no {
  font-size: 13px;
  font-weight: 800;
  color: var(--c-accent-ink);
}

.quiz-source {
  padding: 1px 8px;
  border-radius: 999px;
  background: var(--c-surface-2);
  color: var(--c-text-3);
  font-size: 12px;
  font-weight: 600;
}

.quiz-question {
  margin: 0 0 14px;
  font-size: 17px;
  font-weight: 700;
  line-height: 1.5;
  color: var(--c-text);
}

.quiz-options {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.quiz-option {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  border-radius: var(--radius-md);
  border: 1px solid var(--c-border);
  background: var(--c-surface);
  color: var(--c-text);
  text-align: left;
  font-size: 15px;
  cursor: pointer;
  transition: border-color 0.15s ease, background 0.15s ease, opacity 0.15s ease;
}

.quiz-option:not(:disabled):hover {
  border-color: var(--c-accent);
  background: var(--c-accent-soft);
}

.quiz-option:disabled {
  cursor: default;
}

.option-letter {
  flex-shrink: 0;
  width: 26px;
  height: 26px;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--c-surface-2);
  font-size: 13px;
  font-weight: 800;
  color: var(--c-text-2);
}

.option-text {
  flex-grow: 1;
  min-width: 0;
  word-break: break-word;
}

.option-mark {
  flex-shrink: 0;
}

.quiz-option.is-correct {
  border-color: #22c55e;
  background: #dcfce7;
  color: #15803d;
}

.quiz-option.is-correct .option-letter {
  background: #22c55e;
  color: #fff;
}

.quiz-option.is-wrong {
  border-color: #ef4444;
  background: #fee2e2;
  color: #b91c1c;
}

.quiz-option.is-wrong .option-letter {
  background: #ef4444;
  color: #fff;
}

.quiz-option.is-dim {
  opacity: 0.55;
}

.quiz-explain {
  margin: 14px 0 0;
  padding: 10px 14px;
  border-radius: var(--radius-md);
  font-size: 14px;
  line-height: 1.6;
}

.quiz-explain.ok {
  background: #f0fdf4;
  color: #166534;
}

.quiz-explain.ng {
  background: #fef2f2;
  color: #991b1b;
}

.quiz-result {
  margin-top: 20px;
  padding: 24px 16px;
  text-align: center;
}

.result-label {
  font-size: 14px;
  font-weight: 700;
  color: var(--c-text-2);
}

.result-score {
  margin: 4px 0;
  font-size: 48px;
  font-weight: 800;
  line-height: 1.1;
  color: var(--c-accent-ink);
  font-variant-numeric: tabular-nums;
}

.result-score span {
  font-size: 22px;
  color: var(--c-text-3);
}

.result-text {
  margin: 8px 0 4px;
  font-weight: 700;
  color: var(--c-text);
}

.result-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 10px;
  margin-top: 16px;
}

.result-note {
  margin: 12px 0 0;
  font-size: 13px;
  color: var(--c-text-3);
}

@media (max-width: 575.98px) {
  .quiz-options {
    grid-template-columns: 1fr;
  }

  .quiz-card {
    padding: 16px;
  }
}
</style>
