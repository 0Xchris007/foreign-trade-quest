import test from "node:test";
import assert from "node:assert/strict";
import {
  answerReview,
  createBackup,
  createDefaultState,
  getReviewItems,
  getStageProgress,
  isStageUnlocked,
  migrateState,
  restoreBackup,
  scheduleReview,
  validateCourse,
} from "../src/learning-engine.js";

const course = {
  id: "test-course",
  version: "1.0.0",
  locale: "zh-CN",
  title: "测试课程",
  stages: [
    {
      id: "stage-1",
      title: "第一关",
      summary: "测试摘要",
      outputTitle: "测试产出",
      outputTemplate: "请填写你的测试产出内容",
      tasks: [
        { id: "task-a", title: "任务 A", detail: "完成 A" },
        { id: "task-b", title: "任务 B", detail: "完成 B" },
      ],
      quiz: { question: "正确答案？", options: ["A", "B"], answer: 1 },
      unlockRule: { taskPercent: 50, quizRequired: true, artifactRequired: true, minimumArtifactCharacters: 20 },
    },
    {
      id: "stage-2",
      title: "第二关",
      summary: "测试摘要",
      outputTitle: "测试产出",
      outputTemplate: "请填写第二关测试产出",
      tasks: [{ id: "task-c", title: "任务 C", detail: "完成 C" }],
      quiz: { question: "正确答案？", options: ["A", "B"], answer: 0 },
    },
  ],
};

test("valid course passes validation", () => {
  assert.deepEqual(validateCourse(course), []);
});

test("stage requires task, quiz and artifact evidence", () => {
  const state = createDefaultState(course);
  state.tasks["stage-1.task-a"] = true;
  assert.equal(getStageProgress(course.stages[0], state).passed, false);

  state.quiz["stage-1"] = 1;
  state.notes["stage-1"] = "这是一个已经完成并且可以接受检查的测试产出内容。";
  assert.equal(getStageProgress(course.stages[0], state).passed, true);
  assert.equal(isStageUnlocked(course.stages, 1, state), true);
});

test("backup restores versioned state", () => {
  const state = createDefaultState(course);
  state.profile.product = "太阳能壁灯";
  const restored = restoreBackup(createBackup(course, state), course);
  assert.equal(restored.profile.product, "太阳能壁灯");
  assert.equal(restored.courseVersion, course.version);
});

test("legacy task indexes and passed quiz are migrated", () => {
  const legacy = {
    activeStage: "stage-1",
    tasks: { "stage-1.0": true },
    notes: {},
    quiz: { "stage-1": 0 },
    assets: { product: [], market: [], customer: [] },
  };
  const migrated = migrateState(legacy, course);
  assert.equal(migrated.tasks["stage-1.task-a"], true);
  assert.equal(migrated.quiz["stage-1"], 1);
});

test("enhanced stage requires all seven ability signals", () => {
  const enhancedCourse = structuredClone(course);
  const stage = enhancedCourse.stages[0];
  stage.learningLoop = true;
  stage.knowledgeCards = ["a", "b", "c"].map((id) => ({ id, title: id, concept: id, example: id, misconception: id }));
  stage.scenario = {
    questions: [{ id: "scenario-a", question: "判断", options: ["A", "B"], answer: 1 }],
  };
  stage.assessment = {
    passingScore: 80,
    questions: Array.from({ length: 8 }, (_, index) => ({
      id: `assessment-${index}`,
      question: `题目 ${index}`,
      options: ["A", "B"],
      answer: index % 2,
    })),
  };
  stage.rubric = {
    dimensions: ["a", "b", "c"].map((id) => ({ id, label: id, description: id, required: true })),
  };
  stage.challenge = {
    minimumCharacters: 10,
    criteria: ["a", "b", "c"].map((id) => ({ id, label: id, required: true })),
  };

  const state = createDefaultState(enhancedCourse);
  state.tasks["stage-1.task-a"] = true;
  state.notes["stage-1"] = "这是一个已经完成并且可以接受检查的测试产出内容。";
  stage.knowledgeCards.forEach((card) => (state.knowledge[`stage-1.${card.id}`] = true));
  state.scenario["stage-1.scenario-a"] = 1;
  stage.assessment.questions.forEach((question) => (state.assessment[`stage-1.${question.id}`] = question.answer));
  stage.rubric.dimensions.forEach((dimension) => (state.rubric[`stage-1.${dimension.id}`] = true));
  state.challenge["stage-1"] = { answer: "这是一段足够长的独立挑战回答。", checks: { a: true, b: true, c: true } };

  const progress = getStageProgress(stage, state);
  assert.equal(progress.passed, true);
  assert.equal(progress.percent, 100);
  assert.equal(Object.keys(progress.requirements).length, 7);
});

test("wrong answers follow 1, 3, 7 and 14 day review intervals", () => {
  const state = createDefaultState(course);
  const start = new Date("2026-07-16T00:00:00.000Z");
  const key = scheduleReview(
    state,
    { stageId: "stage-1", source: "assessment", questionId: "q1", selectedAnswer: 0 },
    start,
  );
  assert.equal(getReviewItems(state, new Date("2026-07-17T00:00:00.000Z"))[0].due, true);

  answerReview(state, key, true, new Date("2026-07-17T00:00:00.000Z"));
  assert.equal(state.reviews[key].dueAt, "2026-07-20T00:00:00.000Z");
  answerReview(state, key, true, new Date("2026-07-20T00:00:00.000Z"));
  assert.equal(state.reviews[key].dueAt, "2026-07-27T00:00:00.000Z");
  answerReview(state, key, true, new Date("2026-07-27T00:00:00.000Z"));
  assert.equal(state.reviews[key].dueAt, "2026-08-10T00:00:00.000Z");
  answerReview(state, key, true, new Date("2026-08-10T00:00:00.000Z"));
  assert.equal(state.reviews[key].mastered, true);
});

test("v2 completed stages keep access after the learning loop upgrade", () => {
  const v2State = {
    schemaVersion: 2,
    activeStage: "stage-1",
    tasks: { "stage-1.task-a": true },
    notes: { "stage-1": "这是一个已经完成并且可以接受检查的测试产出内容。" },
    quiz: { "stage-1": 1 },
    assets: { product: [], market: [], customer: [] },
  };
  const migrated = migrateState(v2State, course);
  assert.equal(migrated.quiz["stage-1"], 1);
  assert.equal(migrated.grandfatheredStages["stage-1"], true);
});
