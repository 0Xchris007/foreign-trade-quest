import {
  answerReview,
  createBackup,
  getOverallStats,
  getReviewItems,
  getStageProgress,
  isStageUnlocked,
  migrateState,
  restoreBackup,
  scheduleReview,
  validateCourse,
} from "./src/learning-engine.js";

const coursePath = "./content-packs/foreign-trade-beginner/course.json";
const storageKey = "questLearningEngine.v2";
const legacyStorageKey = "foreignTradeQuest.v1";

let course;
let state;
let activeStage;
let activeTool = "product";
let activeLearningView = "knowledge";
let assessmentCursor = 0;
let activeReviewKey = null;
let toastTimer;

const els = {
  levelNav: document.querySelector("#levelNav"),
  focusTitle: document.querySelector("#focusTitle"),
  focusMeta: document.querySelector("#focusMeta"),
  coursePackName: document.querySelector("#coursePackName"),
  totalProgress: document.querySelector("#totalProgress"),
  doneTasks: document.querySelector("#doneTasks"),
  rankName: document.querySelector("#rankName"),
  stageWindow: document.querySelector("#stageWindow"),
  stageTitle: document.querySelector("#stageTitle"),
  stageBadge: document.querySelector("#stageBadge"),
  stageSummary: document.querySelector("#stageSummary"),
  stageProgressBar: document.querySelector("#stageProgressBar"),
  stagePassState: document.querySelector("#stagePassState"),
  requirementList: document.querySelector("#requirementList"),
  taskList: document.querySelector("#taskList"),
  outputTitle: document.querySelector("#outputTitle"),
  outputNote: document.querySelector("#outputNote"),
  rubricBlock: document.querySelector("#rubricBlock"),
  rubricTitle: document.querySelector("#rubricTitle"),
  rubricState: document.querySelector("#rubricState"),
  rubricList: document.querySelector("#rubricList"),
  learningLoopPanel: document.querySelector("#learningLoopPanel"),
  learningLoopBody: document.querySelector("#learningLoopBody"),
  loopProgress: document.querySelector("#loopProgress"),
  reviewTabLabel: document.querySelector("#reviewTabLabel"),
  simpleQuizPanel: document.querySelector("#simpleQuizPanel"),
  quizQuestion: document.querySelector("#quizQuestion"),
  quizOptions: document.querySelector("#quizOptions"),
  quizState: document.querySelector("#quizState"),
  quizFeedback: document.querySelector("#quizFeedback"),
  toolBody: document.querySelector("#toolBody"),
  setupDialog: document.querySelector("#setupDialog"),
  setupForm: document.querySelector("#setupForm"),
  setupGoal: document.querySelector("#setupGoal"),
  setupMinutes: document.querySelector("#setupMinutes"),
  setupProduct: document.querySelector("#setupProduct"),
  setupMarket: document.querySelector("#setupMarket"),
  setupCustomerType: document.querySelector("#setupCustomerType"),
  importInput: document.querySelector("#importInput"),
  toast: document.querySelector("#toast"),
  appError: document.querySelector("#appError"),
};

async function init() {
  try {
    const response = await fetch(coursePath);
    if (!response.ok) throw new Error(`课程内容加载失败（${response.status}）`);
    course = await response.json();

    const validationErrors = validateCourse(course);
    if (validationErrors.length) throw new Error(validationErrors.join("；"));

    state = loadState();
    activeStage = state.activeStage || course.stages[0].id;
    configureCourseUI();
    bindEvents();
    render();

    if (!state.profile.completedAt) openSetup();
  } catch (error) {
    showAppError(error);
  }
}

function loadState() {
  const current = parseStoredState(storageKey);
  if (current) {
    const migrated = migrateState(current, course);
    localStorage.setItem(storageKey, JSON.stringify(migrated));
    return migrated;
  }

  const legacy = parseStoredState(legacyStorageKey);
  const migrated = migrateState(legacy, course);
  localStorage.setItem(storageKey, JSON.stringify(migrated));
  return migrated;
}

function parseStoredState(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    localStorage.removeItem(key);
    return null;
  }
}

function saveState() {
  state.activeStage = activeStage;
  state.courseVersion = course.version;
  localStorage.setItem(storageKey, JSON.stringify(state));
}

function stageById(id) {
  return course.stages.find((stage) => stage.id === id) || course.stages[0];
}

function configureCourseUI() {
  document.title = `${course.title} · 闯关学习`;
  document.querySelector("#brandTitle").textContent = course.title;
  document.querySelector("#brandSubtitle").textContent = course.subtitle;
  els.coursePackName.textContent = `${course.title} v${course.version}`;

  fillSelect(els.setupGoal, course.onboarding.goals, "选择学习目标");
  fillSelect(els.setupMinutes, course.onboarding.dailyMinutes, null, (value) => `${value} 分钟`);
  fillSelect(els.setupCustomerType, course.onboarding.customerTypes, "选择客户类型");
}

function fillSelect(select, values, placeholder, format = (value) => value) {
  select.innerHTML = "";
  if (placeholder) {
    const option = document.createElement("option");
    option.value = "";
    option.textContent = placeholder;
    select.appendChild(option);
  }
  values.forEach((value) => {
    const option = document.createElement("option");
    option.value = String(value);
    option.textContent = format(value);
    select.appendChild(option);
  });
}

function render() {
  renderNav();
  renderStage();
  renderStats();
  renderTool();
  if (window.lucide) window.lucide.createIcons();
}

function renderNav() {
  els.levelNav.innerHTML = "";
  course.stages.forEach((stage, index) => {
    const unlocked = isStageUnlocked(course.stages, index, state);
    const progress = getStageProgress(stage, state);
    const button = document.createElement("button");
    button.type = "button";
    button.className = `level-button ${stage.id === activeStage ? "active" : ""} ${
      unlocked ? "" : "locked"
    } ${progress.passed ? "passed" : ""}`;
    button.disabled = !unlocked;
    button.innerHTML = `
      <span class="level-index">${progress.passed ? '<i data-lucide="check"></i>' : index + 1}</span>
      <span>
        <span class="level-title">${escapeHtml(stage.title)}</span>
        <span class="level-meta">${escapeHtml(stage.window)} · ${progress.percent}%</span>
      </span>
      <i data-lucide="${unlocked ? "chevron-right" : "lock"}"></i>
    `;
    button.addEventListener("click", () => {
      activeStage = stage.id;
      activeLearningView = "knowledge";
      assessmentCursor = 0;
      activeReviewKey = null;
      saveState();
      render();
    });
    els.levelNav.appendChild(button);
  });
}

function renderStage() {
  const stage = stageById(activeStage);
  const stageIndex = course.stages.findIndex((item) => item.id === stage.id);
  const progress = getStageProgress(stage, state);
  const personalizedFocus = state.profile.product
    ? `${stage.focus} · 当前产品：${state.profile.product}`
    : stage.focus;

  els.focusTitle.textContent = stage.title;
  els.focusMeta.textContent = personalizedFocus;
  els.stageWindow.textContent = stage.window;
  els.stageTitle.textContent = stage.title;
  els.stageBadge.textContent = `第 ${stageIndex + 1} 关`;
  els.stageSummary.textContent = stage.summary;
  els.stageProgressBar.style.width = `${progress.percent}%`;
  setStagePassState(progress);
  els.outputTitle.textContent = stage.outputTitle;
  els.outputNote.value = state.notes[stage.id] ?? stage.outputTemplate;
  els.quizQuestion.textContent = stage.quiz.question;

  renderRequirements(stage, progress);
  renderTasks(stage);
  renderRubric(stage, progress);

  if (stage.learningLoop) {
    els.learningLoopPanel.hidden = false;
    els.simpleQuizPanel.hidden = true;
    renderLearningLoop(stage, progress);
  } else {
    els.learningLoopPanel.hidden = true;
    els.simpleQuizPanel.hidden = false;
    renderQuiz(stage);
  }
}

function renderRequirements(stage, progress) {
  const items = progress.enhanced
    ? [
        { label: "完成知识卡", detail: `${progress.completedKnowledge}/${progress.knowledgeTotal}`, done: progress.requirements.knowledge },
        { label: "通过情境训练", detail: `${progress.scenarioCorrect}/${progress.scenarioTotal}`, done: progress.requirements.scenario },
        { label: `任务达到 ${progress.requiredTaskPercent}%`, detail: `${progress.completedTasks}/${progress.taskTotal}`, done: progress.requirements.tasks },
        { label: "完成本关产出", detail: stage.outputTitle, done: progress.requirements.artifact },
        { label: "通过产出自评", detail: progress.rubricCompleted ? "已通过" : "待检查", done: progress.requirements.rubric },
        { label: "测验达到 80%", detail: `${progress.assessmentScore}%`, done: progress.requirements.assessment },
        { label: "完成独立挑战", detail: progress.challengeCompleted ? "已完成" : "待完成", done: progress.requirements.challenge },
      ]
    : [
        {
          label: `任务达到 ${progress.requiredTaskPercent}%`,
          detail: `${progress.completedTasks}/${progress.taskTotal}`,
          done: progress.requirements.tasks,
        },
        { label: "完成本关产出", detail: stage.outputTitle, done: progress.requirements.artifact },
        { label: "通过关卡小测", detail: progress.quizPassed ? "已通过" : "待通过", done: progress.requirements.quiz },
      ];

  els.requirementList.innerHTML = items
    .map(
      (item) => `
        <div class="requirement-item ${item.done ? "done" : ""}">
          <i data-lucide="${item.done ? "circle-check" : "circle"}"></i>
          <span><strong>${escapeHtml(item.label)}</strong><small>${escapeHtml(item.detail)}</small></span>
        </div>
      `,
    )
    .join("");
}

function setStagePassState(progress) {
  const label = progress.passed ? "已掌握" : progress.grandfathered ? "历史通关" : "进行中";
  els.stagePassState.textContent = label;
  els.stagePassState.className = `badge ${progress.passed ? "" : "muted"}`;
}

function renderTasks(stage) {
  els.taskList.innerHTML = "";
  stage.tasks.forEach((task, index) => {
    const taskId = task.id || index;
    const key = `${stage.id}.${taskId}`;
    const label = document.createElement("label");
    label.className = "task-item";
    label.innerHTML = `
      <input type="checkbox" ${state.tasks[key] ? "checked" : ""} />
      <span>
        <strong>${escapeHtml(task.title)}</strong>
        <span>${escapeHtml(task.detail)}</span>
      </span>
    `;
    label.querySelector("input").addEventListener("change", (event) => {
      state.tasks[key] = event.target.checked;
      saveState();
      render();
    });
    els.taskList.appendChild(label);
  });
}

function renderRubric(stage, progress) {
  if (!stage.rubric) {
    els.rubricBlock.hidden = true;
    return;
  }

  els.rubricBlock.hidden = false;
  els.rubricTitle.textContent = stage.rubric.title;
  els.rubricState.textContent = progress.rubricCompleted ? "已通过" : "待检查";
  els.rubricState.className = `badge ${progress.rubricCompleted ? "" : "muted"}`;
  els.rubricList.innerHTML = stage.rubric.dimensions
    .map((dimension) => {
      const key = `${stage.id}.${dimension.id}`;
      return `
        <label class="rubric-item">
          <input type="checkbox" data-rubric="${escapeHtml(dimension.id)}" ${state.rubric[key] ? "checked" : ""} />
          <span><strong>${escapeHtml(dimension.label)}</strong><small>${escapeHtml(dimension.description)}</small></span>
        </label>
      `;
    })
    .join("");

  els.rubricList.querySelectorAll("[data-rubric]").forEach((input) => {
    input.addEventListener("change", () => {
      state.rubric[`${stage.id}.${input.dataset.rubric}`] = input.checked;
      saveState();
      render();
    });
  });
}

function renderLearningLoop(stage, progress) {
  const tabs = document.querySelectorAll("[data-learning-view]");
  tabs.forEach((tab) => tab.classList.toggle("active", tab.dataset.learningView === activeLearningView));
  const completed = Object.values(progress.requirements).filter(Boolean).length;
  els.loopProgress.textContent = `${completed}/${Object.keys(progress.requirements).length}`;

  const stageReviews = getReviewItems(state).filter((item) => item.stageId === stage.id && !item.mastered);
  els.reviewTabLabel.textContent = stageReviews.length ? `复习中心 ${stageReviews.length}` : "复习中心";

  if (activeLearningView === "scenario") renderScenario(stage);
  else if (activeLearningView === "assessment") renderAssessment(stage, progress);
  else if (activeLearningView === "challenge") renderChallenge(stage);
  else if (activeLearningView === "review") renderReviewCenter(stage);
  else renderKnowledgeCards(stage, progress);

  if (window.lucide) window.lucide.createIcons();
}

function renderKnowledgeCards(stage, progress) {
  els.learningLoopBody.innerHTML = `
    <div class="loop-summary">
      <div><span>知识卡进度</span><strong>${progress.completedKnowledge}/${progress.knowledgeTotal}</strong></div>
      <p>理解交易链、责任边界、付款风险和单据关系后，再进入情境判断。</p>
    </div>
    <div class="knowledge-list">
      ${stage.knowledgeCards
        .map((card, index) => {
          const key = `${stage.id}.${card.id}`;
          const completed = Boolean(state.knowledge[key]);
          return `
            <section class="knowledge-item ${completed ? "completed" : ""}">
              <div class="knowledge-heading">
                <span class="knowledge-index">${index + 1}</span>
                <div><p class="eyebrow">核心概念</p><h4>${escapeHtml(card.title)}</h4></div>
                <button class="secondary-button" type="button" data-knowledge="${escapeHtml(card.id)}">
                  <i data-lucide="${completed ? "check" : "circle"}"></i>
                  <span>${completed ? "已理解" : "标记已理解"}</span>
                </button>
              </div>
              <p class="knowledge-concept">${escapeHtml(card.concept)}</p>
              <div class="knowledge-context">
                <div><span>业务例子</span><p>${escapeHtml(card.example)}</p></div>
                <div><span>常见误区</span><p>${escapeHtml(card.misconception)}</p></div>
              </div>
            </section>
          `;
        })
        .join("")}
    </div>
  `;

  els.learningLoopBody.querySelectorAll("[data-knowledge]").forEach((button) => {
    button.addEventListener("click", () => {
      const key = `${stage.id}.${button.dataset.knowledge}`;
      state.knowledge[key] = !state.knowledge[key];
      saveState();
      render();
    });
  });
}

function renderScenario(stage) {
  const scenario = stage.scenario;
  els.learningLoopBody.innerHTML = `
    <div class="scenario-intro">
      <p class="eyebrow">真实情境</p>
      <h4>${escapeHtml(scenario.title)}</h4>
      <p>${escapeHtml(scenario.background)}</p>
      <ul>${scenario.facts.map((fact) => `<li>${escapeHtml(fact)}</li>`).join("")}</ul>
    </div>
    <div class="scenario-questions">
      ${scenario.questions
        .map((question, questionIndex) => {
          const key = `${stage.id}.${question.id}`;
          const selected = state.scenario[key];
          const answered = selected !== undefined;
          const correct = selected === question.answer;
          return `
            <section class="training-question">
              <div class="question-number">判断 ${questionIndex + 1}/${scenario.questions.length}</div>
              <h4>${escapeHtml(question.question)}</h4>
              <div class="training-options">
                ${question.options
                  .map(
                    (option, optionIndex) => `
                      <button class="training-option ${selected === optionIndex ? "selected" : ""} ${
                        answered && optionIndex === question.answer ? "correct" : ""
                      } ${answered && selected === optionIndex && !correct ? "wrong" : ""}" type="button"
                        data-scenario-question="${escapeHtml(question.id)}" data-option="${optionIndex}">
                        ${escapeHtml(option)}
                      </button>
                    `,
                  )
                  .join("")}
              </div>
              ${
                answered
                  ? `<p class="answer-explanation ${correct ? "correct" : "wrong"}">${escapeHtml(
                      correct ? question.correctExplanation : question.incorrectExplanation,
                    )}</p>`
                  : ""
              }
            </section>
          `;
        })
        .join("")}
    </div>
  `;

  els.learningLoopBody.querySelectorAll("[data-scenario-question]").forEach((button) => {
    button.addEventListener("click", () => {
      const question = scenario.questions.find((item) => item.id === button.dataset.scenarioQuestion);
      const selectedAnswer = Number(button.dataset.option);
      state.scenario[`${stage.id}.${question.id}`] = selectedAnswer;
      if (selectedAnswer !== question.answer) {
        scheduleReview(state, { stageId: stage.id, source: "scenario", questionId: question.id, selectedAnswer });
      }
      saveState();
      render();
    });
  });
}

function renderAssessment(stage, progress) {
  const questions = stage.assessment.questions;
  assessmentCursor = Math.max(0, Math.min(assessmentCursor, questions.length - 1));
  const question = questions[assessmentCursor];
  const key = `${stage.id}.${question.id}`;
  const selected = state.assessment[key];
  const answered = selected !== undefined;
  const correct = selected === question.answer;

  els.learningLoopBody.innerHTML = `
    <div class="assessment-summary">
      <div><span>已作答</span><strong>${progress.assessmentAnswered}/${progress.assessmentTotal}</strong></div>
      <div><span>当前得分</span><strong>${progress.assessmentScore}%</strong></div>
      <div><span>通关要求</span><strong>${progress.requiredAssessmentScore}%</strong></div>
    </div>
    <section class="training-question assessment-question">
      <div class="question-number">题目 ${assessmentCursor + 1}/${questions.length}</div>
      <h4>${escapeHtml(question.question)}</h4>
      <div class="training-options">
        ${question.options
          .map(
            (option, optionIndex) => `
              <button class="training-option ${selected === optionIndex ? "selected" : ""} ${
                answered && optionIndex === question.answer ? "correct" : ""
              } ${answered && selected === optionIndex && !correct ? "wrong" : ""}" type="button"
                data-assessment-option="${optionIndex}">${escapeHtml(option)}</button>
            `,
          )
          .join("")}
      </div>
      ${
        answered
          ? `<p class="answer-explanation ${correct ? "correct" : "wrong"}">${escapeHtml(
              correct ? question.correctExplanation : question.incorrectExplanation,
            )}</p>`
          : ""
      }
    </section>
    <div class="assessment-nav">
      <button class="secondary-button" type="button" data-assessment-nav="previous" ${assessmentCursor === 0 ? "disabled" : ""}>
        <i data-lucide="arrow-left"></i><span>上一题</span>
      </button>
      <button class="secondary-button" type="button" data-assessment-nav="next" ${assessmentCursor === questions.length - 1 ? "disabled" : ""}>
        <span>下一题</span><i data-lucide="arrow-right"></i>
      </button>
    </div>
  `;

  els.learningLoopBody.querySelectorAll("[data-assessment-option]").forEach((button) => {
    button.addEventListener("click", () => {
      const selectedAnswer = Number(button.dataset.assessmentOption);
      state.assessment[key] = selectedAnswer;
      if (selectedAnswer !== question.answer) {
        scheduleReview(state, { stageId: stage.id, source: "assessment", questionId: question.id, selectedAnswer });
      }
      saveState();
      render();
    });
  });

  els.learningLoopBody.querySelectorAll("[data-assessment-nav]").forEach((button) => {
    button.addEventListener("click", () => {
      assessmentCursor += button.dataset.assessmentNav === "next" ? 1 : -1;
      renderLearningLoop(stage, getStageProgress(stage, state));
    });
  });
}

function renderChallenge(stage) {
  if (!state.challenge[stage.id]) state.challenge[stage.id] = { answer: "", checks: {} };
  const record = state.challenge[stage.id];
  const challenge = stage.challenge;
  const answerLength = String(record.answer || "").trim().length;

  els.learningLoopBody.innerHTML = `
    <div class="challenge-intro">
      <p class="eyebrow">减少提示</p>
      <h4>${escapeHtml(challenge.title)}</h4>
      <p>${escapeHtml(challenge.prompt)}</p>
    </div>
    <label class="challenge-answer-label" for="challengeAnswer">我的独立回答</label>
    <textarea class="challenge-answer" id="challengeAnswer" spellcheck="false">${escapeHtml(record.answer || "")}</textarea>
    <div class="character-count" id="challengeCharacterCount">${answerLength}/${challenge.minimumCharacters} 字</div>
    <div class="challenge-criteria">
      ${challenge.criteria
        .map(
          (criterion) => `
            <label class="rubric-item">
              <input type="checkbox" data-challenge-check="${escapeHtml(criterion.id)}" ${record.checks?.[criterion.id] ? "checked" : ""} />
              <span><strong>${escapeHtml(criterion.label)}</strong></span>
            </label>
          `,
        )
        .join("")}
    </div>
  `;

  const answer = els.learningLoopBody.querySelector("#challengeAnswer");
  answer.addEventListener("input", () => {
    record.answer = answer.value;
    saveState();
    els.learningLoopBody.querySelector("#challengeCharacterCount").textContent = `${answer.value.trim().length}/${challenge.minimumCharacters} 字`;
    refreshStageProgress(stage);
  });

  els.learningLoopBody.querySelectorAll("[data-challenge-check]").forEach((input) => {
    input.addEventListener("change", () => {
      record.checks[input.dataset.challengeCheck] = input.checked;
      saveState();
      render();
    });
  });
}

function renderReviewCenter(stage) {
  const items = getReviewItems(state).filter((item) => item.stageId === stage.id);
  const activeItem = items.find((item) => item.key === activeReviewKey && !item.mastered);

  if (activeItem) {
    const question = resolveReviewQuestion(stage, activeItem);
    els.learningLoopBody.innerHTML = `
      <div class="review-heading"><p class="eyebrow">间隔复习</p><h4>${escapeHtml(question.question)}</h4></div>
      <div class="training-options">
        ${question.options
          .map(
            (option, optionIndex) => `<button class="training-option" type="button" data-review-option="${optionIndex}">${escapeHtml(option)}</button>`,
          )
          .join("")}
      </div>
      <button class="text-button" type="button" data-review-back><i data-lucide="arrow-left"></i><span>返回错题列表</span></button>
    `;

    els.learningLoopBody.querySelectorAll("[data-review-option]").forEach((button) => {
      button.addEventListener("click", () => {
        const correct = Number(button.dataset.reviewOption) === question.answer;
        const updated = answerReview(state, activeItem.key, correct);
        saveState();
        activeReviewKey = null;
        const message = correct
          ? updated.mastered
            ? "这道题已完成四轮复习"
            : `回答正确，下次复习：${formatReviewDate(updated.dueAt)}`
          : "回答错误，明天再次复习";
        showToast(message);
        render();
      });
    });
    els.learningLoopBody.querySelector("[data-review-back]").addEventListener("click", () => {
      activeReviewKey = null;
      renderLearningLoop(stage, getStageProgress(stage, state));
    });
    return;
  }

  const activeItems = items.filter((item) => !item.mastered);
  const masteredCount = items.filter((item) => item.mastered).length;
  els.learningLoopBody.innerHTML = `
    <div class="loop-summary">
      <div><span>待复习</span><strong>${activeItems.length}</strong></div>
      <p>答错的情境题和测验题会按照第 1、3、7、14 天出现。</p>
    </div>
    ${
      activeItems.length
        ? `<div class="review-list">${activeItems
            .map((item) => {
              const question = resolveReviewQuestion(stage, item);
              return `
                <div class="review-row">
                  <div>
                    <span class="review-source">${item.source === "scenario" ? "情境训练" : "关卡测验"}</span>
                    <strong>${escapeHtml(question.question)}</strong>
                    <small>${item.due ? "已到复习时间" : `下次复习：${formatReviewDate(item.dueAt)}`}</small>
                  </div>
                  <button class="secondary-button" type="button" data-review-start="${escapeHtml(item.key)}">现在复习</button>
                </div>
              `;
            })
            .join("")}</div>`
        : `<div class="empty-learning-state"><i data-lucide="book-check"></i><strong>暂时没有待复习错题</strong><span>情境题或测验答错后会自动加入。</span></div>`
    }
    ${masteredCount ? `<p class="mastered-count">已完成四轮复习：${masteredCount} 题</p>` : ""}
  `;

  els.learningLoopBody.querySelectorAll("[data-review-start]").forEach((button) => {
    button.addEventListener("click", () => {
      activeReviewKey = button.dataset.reviewStart;
      renderLearningLoop(stage, getStageProgress(stage, state));
    });
  });
}

function resolveReviewQuestion(stage, item) {
  const collection = item.source === "scenario" ? stage.scenario.questions : stage.assessment.questions;
  return collection.find((question) => question.id === item.questionId);
}

function formatReviewDate(value) {
  if (!value) return "已掌握";
  return new Intl.DateTimeFormat("zh-CN", { month: "numeric", day: "numeric" }).format(new Date(value));
}

function refreshStageProgress(stage) {
  const progress = getStageProgress(stage, state);
  els.stageProgressBar.style.width = `${progress.percent}%`;
  setStagePassState(progress);
  renderRequirements(stage, progress);
  renderNav();
  renderStats();
  if (stage.learningLoop) {
    const completed = Object.values(progress.requirements).filter(Boolean).length;
    els.loopProgress.textContent = `${completed}/${Object.keys(progress.requirements).length}`;
  }
  if (window.lucide) window.lucide.createIcons();
}

function renderQuiz(stage) {
  els.quizOptions.innerHTML = "";
  const selected = state.quiz[stage.id];
  stage.quiz.options.forEach((option, index) => {
    const button = document.createElement("button");
    const answered = selected !== undefined;
    button.type = "button";
    button.className = `quiz-option ${selected === index ? "selected" : ""} ${
      answered && index === stage.quiz.answer ? "correct" : ""
    } ${answered && selected === index && index !== stage.quiz.answer ? "wrong" : ""}`;
    button.textContent = option;
    button.addEventListener("click", () => {
      state.quiz[stage.id] = index;
      saveState();
      render();
    });
    els.quizOptions.appendChild(button);
  });

  if (selected === undefined) {
    els.quizState.textContent = "未作答";
    els.quizState.className = "badge muted";
    els.quizFeedback.textContent = "选择答案后，这里会解释判断依据。";
    els.quizFeedback.className = "quiz-feedback muted";
  } else if (selected === stage.quiz.answer) {
    els.quizState.textContent = "通过";
    els.quizState.className = "badge";
    els.quizFeedback.textContent = stage.quiz.correctExplanation;
    els.quizFeedback.className = "quiz-feedback correct";
  } else {
    els.quizState.textContent = "再想想";
    els.quizState.className = "badge muted";
    els.quizFeedback.textContent = stage.quiz.incorrectExplanation;
    els.quizFeedback.className = "quiz-feedback wrong";
  }
}

function renderStats() {
  const stats = getOverallStats(course, state);
  els.totalProgress.textContent = `${stats.mastery}%`;
  els.doneTasks.textContent = `${stats.completedTasks}/${stats.totalTasks}`;
  els.rankName.textContent =
    stats.passedStages >= course.stages.length
      ? "系统操盘手"
      : stats.passedStages >= 3
        ? "成交推进者"
        : stats.passedStages >= 1
          ? "产品侦察员"
          : "新手上路";
}

function renderTool() {
  const schema = course.toolSchemas[activeTool];
  const items = state.assets[activeTool] || [];
  els.toolBody.innerHTML = `
    <form class="tool-form" id="toolForm">
      ${schema.labels.map((label) => `<input aria-label="${label}" placeholder="${label}" />`).join("")}
      <button class="primary-button" type="submit"><i data-lucide="plus"></i><span>添加</span></button>
    </form>
    <div class="asset-list">
      ${
        items.length
          ? items
              .map(
                (item, index) => `
          <div class="asset-row">
            <strong>${escapeHtml(item[0])}</strong>
            <span>${escapeHtml(item[1])}</span>
            <span>${escapeHtml(item[2])}</span>
            <button class="icon-button compact" type="button" data-remove="${index}" aria-label="删除记录" title="删除记录">
              <i data-lucide="trash-2"></i>
            </button>
          </div>
        `,
              )
              .join("")
          : `<p class="stage-summary">${escapeHtml(schema.empty)}</p>`
      }
    </div>
  `;

  document.querySelector("#toolForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const values = [...event.currentTarget.querySelectorAll("input")].map((input) => input.value.trim());
    if (values.every((value) => !value)) return;
    state.assets[activeTool].push(values);
    saveState();
    render();
    showToast("记录已添加");
  });

  els.toolBody.querySelectorAll("[data-remove]").forEach((button) => {
    button.addEventListener("click", () => {
      state.assets[activeTool].splice(Number(button.dataset.remove), 1);
      saveState();
      render();
    });
  });
}

function bindEvents() {
  document.querySelectorAll(".tool-tab").forEach((button) => {
    button.addEventListener("click", () => {
      activeTool = button.dataset.tool;
      document.querySelectorAll(".tool-tab").forEach((tab) => tab.classList.remove("active"));
      button.classList.add("active");
      renderTool();
      if (window.lucide) window.lucide.createIcons();
    });
  });

  document.querySelectorAll("[data-learning-view]").forEach((button) => {
    button.addEventListener("click", () => {
      activeLearningView = button.dataset.learningView;
      activeReviewKey = null;
      renderLearningLoop(stageById(activeStage), getStageProgress(stageById(activeStage), state));
    });
  });

  els.outputNote.addEventListener("input", () => {
    state.notes[activeStage] = els.outputNote.value;
    saveState();
    refreshStageProgress(stageById(activeStage));
  });

  document.querySelector("#copyOutputButton").addEventListener("click", async () => {
    await navigator.clipboard.writeText(els.outputNote.value);
    showToast("本关产出已复制");
  });

  document.querySelector("#exportButton").addEventListener("click", exportProgress);
  document.querySelector("#importButton").addEventListener("click", () => els.importInput.click());
  document.querySelector("#settingsButton").addEventListener("click", openSetup);
  document.querySelector("#resetButton").addEventListener("click", resetProgress);
  els.importInput.addEventListener("change", importProgress);
  els.setupForm.addEventListener("submit", saveProfile);
}

function openSetup() {
  els.setupGoal.value = state.profile.goal || "";
  els.setupMinutes.value = String(state.profile.dailyMinutes || 30);
  els.setupProduct.value = state.profile.product || "";
  els.setupMarket.value = state.profile.market || "";
  els.setupCustomerType.value = state.profile.customerType || "";
  if (typeof els.setupDialog.showModal === "function") els.setupDialog.showModal();
  else els.setupDialog.setAttribute("open", "");
}

function saveProfile(event) {
  event.preventDefault();
  state.profile = {
    goal: els.setupGoal.value,
    dailyMinutes: Number(els.setupMinutes.value),
    product: els.setupProduct.value.trim(),
    market: els.setupMarket.value.trim(),
    customerType: els.setupCustomerType.value,
    completedAt: state.profile.completedAt || new Date().toISOString(),
  };
  saveState();
  els.setupDialog.close();
  render();
  showToast("学习设置已保存");
}

function exportProgress() {
  const backup = createBackup(course, state);
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${course.id}-progress-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  URL.revokeObjectURL(url);
  showToast("学习备份已导出");
}

async function importProgress(event) {
  const file = event.target.files?.[0];
  event.target.value = "";
  if (!file) return;

  try {
    const backup = JSON.parse(await file.text());
    const restored = restoreBackup(backup, course);
    const summary = getOverallStats(course, restored);
    const confirmed = window.confirm(
      `将恢复 ${summary.completedTasks}/${summary.totalTasks} 个任务和 ${summary.passedStages} 个已通关关卡。继续吗？`,
    );
    if (!confirmed) return;

    state = restored;
    activeStage = state.activeStage;
    saveState();
    render();
    showToast("学习记录已恢复");
  } catch (error) {
    window.alert(`无法导入：${error.message}`);
  }
}

function resetProgress() {
  const confirmed = window.confirm("确定清空当前学习进度？建议先导出备份。");
  if (!confirmed) return;
  localStorage.removeItem(storageKey);
  state = migrateState(null, course);
  activeStage = course.stages[0].id;
  activeLearningView = "knowledge";
  assessmentCursor = 0;
  activeReviewKey = null;
  saveState();
  render();
  openSetup();
}

function showToast(message) {
  window.clearTimeout(toastTimer);
  els.toast.textContent = message;
  els.toast.classList.add("show");
  toastTimer = window.setTimeout(() => els.toast.classList.remove("show"), 2200);
}

function showAppError(error) {
  els.appError.hidden = false;
  els.appError.innerHTML = `
    <strong>课程暂时无法打开</strong>
    <span>${escapeHtml(error.message)}</span>
    <small>请通过本地服务器或 GitHub Pages 访问，并检查课程内容格式。</small>
  `;
}

function escapeHtml(value) {
  return String(value || "").replace(/[&<>"']/g, (char) => {
    return {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;",
    }[char];
  });
}

init();
