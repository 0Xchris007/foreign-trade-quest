export const CURRENT_SCHEMA_VERSION = 3;
export const REVIEW_INTERVAL_DAYS = [1, 3, 7, 14];

export function validateCourse(course) {
  const errors = [];

  if (!course || typeof course !== "object") {
    return ["课程内容必须是一个对象"];
  }

  ["id", "version", "locale", "title"].forEach((field) => {
    if (!course[field]) errors.push(`课程缺少字段：${field}`);
  });

  if (!Array.isArray(course.stages) || course.stages.length === 0) {
    errors.push("课程至少需要一个关卡");
    return errors;
  }

  const stageIds = new Set();
  course.stages.forEach((stage, stageIndex) => {
    const label = `第 ${stageIndex + 1} 关`;
    ["id", "title", "summary", "outputTitle", "outputTemplate"].forEach((field) => {
      if (!stage[field]) errors.push(`${label}缺少字段：${field}`);
    });

    if (stageIds.has(stage.id)) errors.push(`${label}的 id 重复：${stage.id}`);
    stageIds.add(stage.id);

    if (!Array.isArray(stage.tasks) || stage.tasks.length === 0) {
      errors.push(`${label}至少需要一个任务`);
    }

    if (!stage.quiz?.question || !Array.isArray(stage.quiz.options) || stage.quiz.options.length < 2) {
      errors.push(`${label}的测验配置不完整`);
    } else if (!Number.isInteger(stage.quiz.answer) || !stage.quiz.options[stage.quiz.answer]) {
      errors.push(`${label}的测验正确答案无效`);
    }

    if (stage.learningLoop) {
      if (!Array.isArray(stage.knowledgeCards) || stage.knowledgeCards.length < 3) {
        errors.push(`${label}的完整学习闭环至少需要 3 张知识卡`);
      }
      if (!Array.isArray(stage.scenario?.questions) || stage.scenario.questions.length === 0) {
        errors.push(`${label}的情境训练至少需要 1 道判断题`);
      }
      if (!Array.isArray(stage.assessment?.questions) || stage.assessment.questions.length < 8) {
        errors.push(`${label}的关卡测验至少需要 8 道题`);
      }
      if (!Array.isArray(stage.rubric?.dimensions) || stage.rubric.dimensions.length < 3) {
        errors.push(`${label}的产出自评至少需要 3 个维度`);
      }
      if (!Array.isArray(stage.challenge?.criteria) || stage.challenge.criteria.length < 3) {
        errors.push(`${label}的独立挑战至少需要 3 项检查标准`);
      }
    }
  });

  return errors;
}

export function createDefaultState(course) {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    courseId: course.id,
    courseVersion: course.version,
    activeStage: course.stages[0].id,
    profile: {
      goal: "",
      dailyMinutes: 30,
      product: "",
      market: "",
      customerType: "",
      completedAt: null,
    },
    tasks: {},
    notes: {},
    quiz: {},
    knowledge: {},
    scenario: {},
    assessment: {},
    rubric: {},
    challenge: {},
    reviews: {},
    grandfatheredStages: {},
    assets: { product: [], market: [], customer: [] },
  };
}

export function migrateState(rawState, course) {
  const next = createDefaultState(course);
  if (!rawState || typeof rawState !== "object") return next;

  next.activeStage = course.stages.some((stage) => stage.id === rawState.activeStage)
    ? rawState.activeStage
    : next.activeStage;
  const legacyV1 = !rawState.schemaVersion || rawState.schemaVersion < 2;
  next.tasks = { ...safeObject(rawState.tasks) };
  next.notes = safeObject(rawState.notes);
  next.quiz = legacyV1 ? {} : safeObject(rawState.quiz);
  next.knowledge = safeObject(rawState.knowledge);
  next.scenario = safeObject(rawState.scenario);
  next.assessment = safeObject(rawState.assessment);
  next.rubric = safeObject(rawState.rubric);
  next.challenge = safeObject(rawState.challenge);
  next.reviews = safeObject(rawState.reviews);
  next.grandfatheredStages = safeObject(rawState.grandfatheredStages);
  next.assets = {
    product: safeArray(rawState.assets?.product),
    market: safeArray(rawState.assets?.market),
    customer: safeArray(rawState.assets?.customer),
  };
  next.profile = {
    ...next.profile,
    ...safeObject(rawState.profile),
  };

  if (legacyV1) {
    course.stages.forEach((stage) => {
      stage.tasks.forEach((task, index) => {
        if (rawState.tasks?.[`${stage.id}.${index}`]) {
          next.tasks[`${stage.id}.${task.id || index}`] = true;
        }
      });

      if (rawState.quiz?.[stage.id] === 0) {
        next.quiz[stage.id] = stage.quiz.answer;
      }
    });
  }

  if (rawState.schemaVersion === 2) {
    course.stages.forEach((stage) => {
      if (legacyStagePassed(stage, rawState)) next.grandfatheredStages[stage.id] = true;
    });
  }

  next.schemaVersion = CURRENT_SCHEMA_VERSION;
  next.courseId = course.id;
  next.courseVersion = course.version;
  return next;
}

export function getStageProgress(stage, state) {
  const completedTasks = stage.tasks.filter((task, index) => {
    const taskId = task.id || index;
    return Boolean(state.tasks[`${stage.id}.${taskId}`]);
  }).length;
  const taskTotal = stage.tasks.length;
  const taskPercent = taskTotal ? Math.round((completedTasks / taskTotal) * 100) : 0;
  const quizPassed = state.quiz[stage.id] === stage.quiz.answer;
  const note = String(state.notes[stage.id] || "").trim();
  const template = String(stage.outputTemplate || "").trim();
  const minimumLength = stage.unlockRule?.minimumArtifactCharacters || 40;
  const artifactCompleted = note !== template && note.length >= minimumLength;
  const requiredTaskPercent = stage.unlockRule?.taskPercent ?? 75;

  const enhanced = Boolean(stage.learningLoop);
  const knowledgeCards = stage.knowledgeCards || [];
  const completedKnowledge = knowledgeCards.filter((card) => state.knowledge?.[`${stage.id}.${card.id}`]).length;
  const knowledgeCompleted = knowledgeCards.length > 0 && completedKnowledge === knowledgeCards.length;

  const scenarioQuestions = stage.scenario?.questions || [];
  const scenarioCorrect = scenarioQuestions.filter(
    (question) => state.scenario?.[`${stage.id}.${question.id}`] === question.answer,
  ).length;
  const scenarioPassed = scenarioQuestions.length > 0 && scenarioCorrect === scenarioQuestions.length;

  const assessmentQuestions = stage.assessment?.questions || [];
  const assessmentAnswered = assessmentQuestions.filter(
    (question) => state.assessment?.[`${stage.id}.${question.id}`] !== undefined,
  ).length;
  const assessmentCorrect = assessmentQuestions.filter(
    (question) => state.assessment?.[`${stage.id}.${question.id}`] === question.answer,
  ).length;
  const assessmentScore = assessmentQuestions.length
    ? Math.round((assessmentCorrect / assessmentQuestions.length) * 100)
    : 0;
  const requiredAssessmentScore = stage.assessment?.passingScore ?? 80;
  const assessmentPassed = assessmentQuestions.length > 0 && assessmentScore >= requiredAssessmentScore;

  const rubricDimensions = stage.rubric?.dimensions || [];
  const requiredRubricDimensions = rubricDimensions.filter((dimension) => dimension.required !== false);
  const rubricCompleted =
    requiredRubricDimensions.length > 0 &&
    requiredRubricDimensions.every((dimension) => state.rubric?.[`${stage.id}.${dimension.id}`]);

  const challengeRecord = state.challenge?.[stage.id] || { answer: "", checks: {} };
  const challengeCriteria = stage.challenge?.criteria || [];
  const requiredChallengeCriteria = challengeCriteria.filter((criterion) => criterion.required !== false);
  const challengeCompleted =
    String(challengeRecord.answer || "").trim().length >= (stage.challenge?.minimumCharacters || 100) &&
    requiredChallengeCriteria.length > 0 &&
    requiredChallengeCriteria.every((criterion) => challengeRecord.checks?.[criterion.id]);

  const requirements = enhanced
    ? {
        knowledge: knowledgeCompleted,
        scenario: scenarioPassed,
        tasks: taskPercent >= requiredTaskPercent,
        artifact: artifactCompleted,
        rubric: rubricCompleted,
        assessment: assessmentPassed,
        challenge: challengeCompleted,
      }
    : {
        tasks: taskPercent >= requiredTaskPercent,
        quiz: stage.unlockRule?.quizRequired === false || quizPassed,
        artifact: stage.unlockRule?.artifactRequired === false || artifactCompleted,
      };

  const completedRequirements = Object.values(requirements).filter(Boolean).length;
  const percent = enhanced
    ? Math.round((completedRequirements / Object.keys(requirements).length) * 100)
    : Math.round(taskPercent * 0.5 + (quizPassed ? 20 : 0) + (artifactCompleted ? 30 : 0));
  const passed = Object.values(requirements).every(Boolean);
  const grandfathered = Boolean(state.grandfatheredStages?.[stage.id]);

  return {
    completedTasks,
    taskTotal,
    taskPercent,
    quizPassed,
    artifactCompleted,
    requiredTaskPercent,
    requirements,
    enhanced,
    completedKnowledge,
    knowledgeTotal: knowledgeCards.length,
    knowledgeCompleted,
    scenarioCorrect,
    scenarioTotal: scenarioQuestions.length,
    scenarioPassed,
    assessmentAnswered,
    assessmentCorrect,
    assessmentTotal: assessmentQuestions.length,
    assessmentScore,
    requiredAssessmentScore,
    assessmentPassed,
    rubricCompleted,
    challengeCompleted,
    passed,
    grandfathered,
    unlockPassed: passed || grandfathered,
    percent,
  };
}

export function isStageUnlocked(stages, index, state) {
  if (index === 0) return true;
  return getStageProgress(stages[index - 1], state).unlockPassed;
}

export function getOverallStats(course, state) {
  const totalTasks = course.stages.reduce((sum, stage) => sum + stage.tasks.length, 0);
  const completedTasks = course.stages.reduce(
    (sum, stage) => sum + getStageProgress(stage, state).completedTasks,
    0,
  );
  const passedStages = course.stages.filter((stage) => getStageProgress(stage, state).unlockPassed).length;
  const mastery = Math.round(
    course.stages.reduce((sum, stage) => sum + getStageProgress(stage, state).percent, 0) /
      course.stages.length,
  );

  return { totalTasks, completedTasks, passedStages, mastery };
}

export function createBackup(course, state) {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    course: { id: course.id, version: course.version },
    data: migrateState(state, course),
  };
}

export function restoreBackup(backup, course) {
  if (!backup || typeof backup !== "object") throw new Error("备份文件格式无效");
  if (backup.course?.id && backup.course.id !== course.id) {
    throw new Error(`该备份属于其他课程：${backup.course.id}`);
  }

  const source = backup.data || backup;
  return migrateState(source, course);
}

export function scheduleReview(state, review, now = new Date()) {
  const key = `${review.stageId}.${review.source}.${review.questionId}`;
  const existing = state.reviews?.[key];
  if (!state.reviews) state.reviews = {};

  state.reviews[key] = {
    stageId: review.stageId,
    source: review.source,
    questionId: review.questionId,
    selectedAnswer: review.selectedAnswer,
    intervalIndex: 0,
    dueAt: addDays(now, REVIEW_INTERVAL_DAYS[0]).toISOString(),
    attempts: existing?.attempts || 0,
    mastered: false,
  };
  return key;
}

export function answerReview(state, key, correct, now = new Date()) {
  const item = state.reviews?.[key];
  if (!item) throw new Error("复习项目不存在");

  item.attempts = (item.attempts || 0) + 1;
  if (!correct) {
    item.intervalIndex = 0;
    item.dueAt = addDays(now, REVIEW_INTERVAL_DAYS[0]).toISOString();
    item.mastered = false;
    return item;
  }

  if (item.intervalIndex >= REVIEW_INTERVAL_DAYS.length - 1) {
    item.mastered = true;
    item.dueAt = null;
    return item;
  }

  item.intervalIndex += 1;
  item.dueAt = addDays(now, REVIEW_INTERVAL_DAYS[item.intervalIndex]).toISOString();
  return item;
}

export function getReviewItems(state, now = new Date()) {
  return Object.entries(state.reviews || {})
    .map(([key, item]) => ({
      key,
      ...item,
      due: !item.mastered && item.dueAt ? new Date(item.dueAt) <= now : false,
    }))
    .sort((a, b) => {
      if (a.mastered !== b.mastered) return a.mastered ? 1 : -1;
      return String(a.dueAt || "9999").localeCompare(String(b.dueAt || "9999"));
    });
}

function legacyStagePassed(stage, state) {
  const taskTotal = stage.tasks.length;
  const completed = stage.tasks.filter((task, index) => {
    return state.tasks?.[`${stage.id}.${task.id || index}`] || state.tasks?.[`${stage.id}.${index}`];
  }).length;
  const taskPercent = taskTotal ? Math.round((completed / taskTotal) * 100) : 0;
  const note = String(state.notes?.[stage.id] || "").trim();
  const template = String(stage.outputTemplate || "").trim();
  const artifactCompleted =
    note !== template && note.length >= (stage.unlockRule?.minimumArtifactCharacters || 40);
  return (
    taskPercent >= (stage.unlockRule?.taskPercent ?? 75) &&
    state.quiz?.[stage.id] === stage.quiz.answer &&
    artifactCompleted
  );
}

function addDays(value, days) {
  const date = new Date(value);
  date.setDate(date.getDate() + days);
  return date;
}

function safeObject(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

function safeArray(value) {
  return Array.isArray(value) ? value : [];
}
