// Student profiles close the tutoring loop: weak points → homework → grading →
// mistakes → redo → mastered. Everything here is pure state logic; the UI lives in Students.jsx.
export const STUDENT_NAME_LIMIT = 40;
export const STUDENT_GROUP_LIMIT = 30;
export const STUDENT_NOTE_LIMIT = 200;
export const STUDENT_TAG_LIMIT = 30;
export const STUDENT_MISTAKE_LIMIT = 500;
export const STUDENT_HOMEWORK_LIMIT = 200;
export const HOMEWORK_PER_TAG = 2;
export const HOMEWORK_PER_TAG_MAX = 10;
// Retired cause labels are only kept here to clean up legacy profile tags.
const LEGACY_MISTAKE_CAUSES = ["审题不清", "概念不清", "计算失误", "思路不清", "步骤不规范", "时间不够"];

const list = value => Array.isArray(value) ? value : [];
const clip = (value, max) => String(value ?? "").trim().slice(0, max);
const unique = values => [...new Set(list(values).map(v => String(v ?? "").trim()).filter(Boolean))];
const live = questions => questions.filter(q => !q.deleted);
const time = value => Date.parse(value) || 0;
const byZh = (a, b) => a.localeCompare(b, "zh-CN");

// Older profiles kept 班级 in the note, 错因 among tags and a flat `assigned` list.
export function normalizeStudent(raw) {
  const s = { ...raw };
  let note = clip(s.note, STUDENT_NOTE_LIMIT), group = clip(s.group, STUDENT_GROUP_LIMIT);
  if (!("group" in raw) && /^[^\s,，;；]{1,16}班$/.test(note)) [group, note] = [note, ""];
  const rawTags = unique(s.tags);
  const tags = rawTags.filter(tag => !LEGACY_MISTAKE_CAUSES.includes(tag)).slice(0, STUDENT_TAG_LIMIT);
  const mastered = [];
  for (const m of list(s.mastered)) {
    const tag = clip(m?.tag, 80);
    if (tag && !tags.includes(tag) && !mastered.some(x => x.tag === tag)) mastered.push({ tag, at: m.at || s.updatedAt || "" });
  }
  const mistakes = [];
  for (const m of list(s.mistakes)) {
    if (!m || typeof m.id !== "string" || mistakes.some(x => x.id === m.id)) continue;
    mistakes.push({ ...m, times: Math.max(1, Number(m.times) || 1), last: m.last || m.at });
  }
  const homework = list(s.homework).filter(h => h && typeof h.id === "string")
    .map(h => ({ ...h, ids: unique(h.ids), tags: unique(h.tags), redo: unique(h.redo) }));
  if (list(s.assigned).length && !homework.some(h => h.id === "earlier"))
    homework.push({ id: "earlier", at: s.assignedAt || s.updatedAt || s.at || "", title: "此前选题", ids: unique(s.assigned), tags: [], redo: [] });
  delete s.causes;
  delete s.assigned;
  delete s.assignedAt;
  return { ...s, name: clip(s.name, STUDENT_NAME_LIMIT), group, note, tags, mastered,
    mistakes: mistakes.slice(0, STUDENT_MISTAKE_LIMIT), homework: homework.slice(0, STUDENT_HOMEWORK_LIMIT) };
}

// Returns true when stored profiles changed shape, so boot can persist the migration once.
export function normalizeStudents(state) {
  if (!Array.isArray(state.students)) return false;
  const next = state.students.filter(s => s && typeof s.id === "string").map(normalizeStudent);
  const changed = JSON.stringify(next) !== JSON.stringify(state.students);
  if (changed) state.students = next;
  return changed;
}

// Knowledge points lead the list; standardized solution methods follow.
export const studentTagOptions = (questions, taxonomy = [], current = []) => {
  const qs = live(questions);
  return [...new Set([...taxonomy, ...qs.flatMap(q => q.tags || []), ...qs.flatMap(q => q.methods || []), ...current])];
};

// A label that only appears as a solution method filters by method; everything else is a knowledge point.
export const studentTagFilter = (questions, tag) => {
  const qs = live(questions);
  return !qs.some(q => (q.tags || []).includes(tag)) && qs.some(q => (q.methods || []).includes(tag))
    ? { method: tag } : { tag };
};

const matches = (q, filter) => filter.method ? (q.methods || []).includes(filter.method) : (q.tags || []).includes(filter.tag);

export const studentTagCounts = (pool, questions, tags) =>
  Object.fromEntries([...new Set(tags)].map(tag => [tag, pool.filter(q => matches(q, studentTagFilter(questions, tag))).length]));

export const openMistakes = student => list(student.mistakes).filter(m => !m.fixedAt);

// Open mistakes per knowledge point or method, counting a question once per label.
export function mistakeTagCounts(student, questions) {
  const byId = new Map(live(questions).map(q => [q.id, q]));
  const counts = {};
  for (const m of openMistakes(student)) {
    const q = byId.get(m.id);
    if (q) for (const tag of new Set([...(q.tags || []), ...(q.methods || [])])) counts[tag] = (counts[tag] || 0) + 1;
  }
  return counts;
}

// Labels that keep showing up (twice or more) in open mistakes but are not on the profile yet.
export function suggestedWeakTags(student, questions, limit = 6) {
  const known = new Set([...list(student.tags), ...list(student.mastered).map(m => m.tag)]);
  const knowledge = new Set(live(questions).flatMap(q => q.tags || []));
  return Object.entries(mistakeTagCounts(student, questions))
    .filter(([tag, count]) => count >= 2 && !known.has(tag))
    .sort((a, b) => b[1] - a[1] || knowledge.has(b[0]) - knowledge.has(a[0]) || byZh(a[0], b[0]))
    .slice(0, limit).map(([tag, count]) => ({ tag, count }));
}

export const matchesStudent = (student, query) => {
  const text = String(query || "").trim().toLowerCase();
  return !text || [student.name, student.group, student.note, ...list(student.tags)]
    .some(value => String(value || "").toLowerCase().includes(text));
};

// Named groups in Chinese order; students without a group come last as "".
export function studentGroups(students) {
  const counts = new Map();
  for (const s of students) counts.set(s.group || "", (counts.get(s.group || "") || 0) + 1);
  return [...counts].sort(([a], [b]) => (!a) - (!b) || byZh(a, b)).map(([group, count]) => ({ group, count }));
}

export const sortStudents = students => [...students].sort((a, b) =>
  (!a.group) - (!b.group) || byZh(a.group || "", b.group || "") || byZh(a.name, b.name) || byZh(a.note || "", b.note || ""));

// Weak points shared by at least two students, most widespread first.
export function commonWeakTags(students, limit = 6) {
  const counts = new Map();
  for (const s of students) for (const tag of new Set(list(s.tags))) counts.set(tag, (counts.get(tag) || 0) + 1);
  return [...counts].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1] || byZh(a[0], b[0]))
    .slice(0, limit).map(([tag, count]) => ({ tag, count }));
}

// Every question this student has already seen: previous homework and recorded mistakes.
export const seenQuestions = student =>
  [...new Set([...list(student.homework).flatMap(h => h.ids), ...list(student.mistakes).map(m => m.id)])];

// Small deterministic generator, so "换一批" can step through previews that are exactly what gets added.
export const seededRandom = seed => {
  let x = (Math.abs(Math.floor(seed)) % 2147483646) + 1;
  return () => (x = (x * 16807) % 2147483647) / 2147483647;
};

// `pool` is the visible bank (deleted and hidden numbers removed). Redo questions come from the
// oldest open mistakes; each weak point then draws independently, never repeating a question.
export function planHomework({ pool, questions = pool, counts = {}, tags = Object.keys(counts), redo = [], redoCount = 0,
  exclude = [], avoid = [], random = Math.random }) {
  const visible = new Set(pool.map(q => q.id)), skip = new Set(exclude);
  const redoIds = redo.filter(id => visible.has(id) && !skip.has(id)).slice(0, Math.max(0, redoCount));
  const chosen = new Set(redoIds);
  for (const id of avoid) skip.add(id);
  const rows = tags.map(tag => {
    const filter = studentTagFilter(questions, tag);
    const candidates = pool.filter(q => matches(q, filter) && !skip.has(q.id));
    const shuffled = [...candidates];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    const ids = shuffled.filter(q => !chosen.has(q.id)).slice(0, Math.max(0, counts[tag] ?? 0)).map(q => q.id);
    ids.forEach(id => chosen.add(id));
    return { tag, filter, available: candidates.length, ids };
  });
  return { rows, redo: redoIds, ids: [...rows.flatMap(row => row.ids), ...redoIds] };
}

// Oldest open mistakes first: the longer a mistake waits, the more it needs another attempt.
export const redoCandidates = student =>
  openMistakes(student).slice().sort((a, b) => time(a.at) - time(b.at)).map(m => m.id);

export const homeworkTitle = (name, date = new Date()) => `${name} · ${date.getMonth() + 1}月${date.getDate()}日练习`;

const find = (state, id) => {
  const student = (state.students || []).find(item => item.id === id);
  if (!student) throw Error("学生档案已删除");
  return student;
};

export function upsertStudent(state, input, now = new Date().toISOString()) {
  const name = String(input.name || "").trim();
  if (!name) throw Error("请填写学生姓名");
  if (name.length > STUDENT_NAME_LIMIT) throw Error(`学生姓名最多 ${STUDENT_NAME_LIMIT} 个字`);
  if (!/^[A-Za-z0-9_-]+$/.test(input.id || "")) throw Error("学生档案编号无效");
  const group = String(input.group || "").trim();
  if (group.length > STUDENT_GROUP_LIMIT) throw Error(`班级 / 分组最多 ${STUDENT_GROUP_LIMIT} 个字`);
  const note = String(input.note || "").trim();
  if (note.length > STUDENT_NOTE_LIMIT) throw Error(`备注最多 ${STUDENT_NOTE_LIMIT} 个字`);
  const tags = unique(input.tags);
  if (tags.length > STUDENT_TAG_LIMIT) throw Error(`薄弱点最多 ${STUDENT_TAG_LIMIT} 个`);
  state.students ??= [];
  const existing = state.students.find(student => student.id === input.id);
  const mastered = list(existing?.mastered).filter(m => !tags.includes(m.tag));
  const next = { mistakes: [], homework: [], ...existing, id: input.id, name, group, note, tags, mastered,
    at: existing?.at || now, updatedAt: now };
  delete next.causes;
  if (existing) { delete existing.causes; Object.assign(existing, next); }
  else state.students.push(next);
  return next;
}

export function removeStudent(state, id) {
  const before = (state.students || []).length;
  state.students = (state.students || []).filter(student => student.id !== id);
  if (state.basketHomework?.student === id) delete state.basketHomework;
  return state.students.length < before;
}

// status: "weak" (default), "mastered" keeps it as progress history, null forgets it entirely.
export function setWeakTag(state, id, tag, status = "weak", now = new Date().toISOString()) {
  const student = find(state, id);
  const label = String(tag || "").trim();
  if (!label) throw Error("请选择薄弱点");
  const tags = list(student.tags);
  if (status === "weak" && !tags.includes(label) && tags.length >= STUDENT_TAG_LIMIT) throw Error(`薄弱点最多 ${STUDENT_TAG_LIMIT} 个`);
  student.mastered = list(student.mastered).filter(m => m.tag !== label);
  if (status === "weak") student.tags = tags.includes(label) ? tags : [...tags, label];
  else {
    student.tags = tags.filter(t => t !== label);
    if (status === "mastered") student.mastered.unshift({ tag: label, at: now });
  }
  student.updatedAt = now;
  return student;
}

const bumpMistake = (student, qid, now, from) => {
  student.mistakes ??= [];
  const m = student.mistakes.find(x => x.id === qid);
  if (m) {
    m.times = (m.times || 1) + 1;
    m.last = now;
    delete m.fixedAt;
  } else student.mistakes.unshift({ id: qid, at: now, last: now, times: 1, ...(from ? { from } : {}) });
};
const dropMistake = (student, qid) => {
  const m = list(student.mistakes).find(x => x.id === qid);
  if (!m) return;
  if (m.times > 1) m.times--;
  else student.mistakes = student.mistakes.filter(x => x !== m);
};
const capMistakes = student => {
  if (student.mistakes.length <= STUDENT_MISTAKE_LIMIT) return;
  // Corrected mistakes go first; open ones are what the teacher still needs.
  const fixed = student.mistakes.filter(m => m.fixedAt).sort((a, b) => time(a.fixedAt) - time(b.fixedAt));
  const drop = new Set(fixed.slice(0, student.mistakes.length - STUDENT_MISTAKE_LIMIT));
  student.mistakes = student.mistakes.filter(m => !drop.has(m)).slice(0, STUDENT_MISTAKE_LIMIT);
};

// The question-detail dialog sets exactly which students currently have this question open.
// Unticking removes the record (and its homework mark), because it was recorded by mistake.
export function setQuestionMistakes(state, qid, studentIds, now = new Date().toISOString()) {
  const wanted = new Set(studentIds), changed = [];
  for (const student of state.students || []) {
    const open = openMistakes(student).some(m => m.id === qid);
    if (wanted.has(student.id) && !open) {
      bumpMistake(student, qid, now);
      capMistakes(student);
    } else if (!wanted.has(student.id) && open) {
      student.mistakes = student.mistakes.filter(m => m.id !== qid);
      for (const h of list(student.homework)) if (h.wrong?.includes(qid)) h.wrong = h.wrong.filter(id => id !== qid);
    } else continue;
    student.updatedAt = now;
    changed.push(student.id);
  }
  return changed;
}

export function setMistakeFixed(state, id, qid, fixed, now = new Date().toISOString()) {
  const student = find(state, id);
  const m = list(student.mistakes).find(x => x.id === qid);
  if (!m) throw Error("错题记录已删除");
  if (fixed) m.fixedAt = now;
  else delete m.fixedAt;
  student.updatedAt = now;
  return m;
}

// Newest first; the cap drops the oldest records.
export function addHomework(state, id, { id: hid, title, ids, tags = [], redo = [] }, now = new Date().toISOString()) {
  const student = find(state, id);
  if (!/^[A-Za-z0-9_-]+$/.test(hid || "")) throw Error("作业编号无效");
  const entry = { id: hid, at: now, title: String(title || "").trim() || homeworkTitle(student.name, new Date(now)),
    ids: unique(ids), tags: unique(tags), redo: unique(redo).filter(q => ids.includes(q)) };
  student.homework = [entry, ...list(student.homework).filter(h => h.id !== hid)].slice(0, STUDENT_HOMEWORK_LIMIT);
  student.updatedAt = now;
  return entry;
}

export function removeHomework(state, id, hid) {
  const student = find(state, id);
  student.homework = list(student.homework).filter(h => h.id !== hid);
  if (state.basketHomework?.homework === hid) delete state.basketHomework;
  return student;
}

// Grading replaces the wrong list. Newly wrong questions become (or reopen) mistakes; questions
// unticked on a regrade are taken back; older open mistakes answered right this time count as corrected.
export function gradeHomework(state, id, hid, wrongIds, now = new Date().toISOString()) {
  const student = find(state, id);
  const hw = list(student.homework).find(h => h.id === hid);
  if (!hw) throw Error("作业记录已删除");
  const previous = new Set(hw.wrong || []), wrong = unique(wrongIds).filter(q => hw.ids.includes(q));
  for (const qid of wrong) if (!previous.has(qid)) bumpMistake(student, qid, now, hid);
  for (const qid of previous) if (!wrong.includes(qid)) dropMistake(student, qid);
  for (const m of openMistakes(student))
    if (hw.ids.includes(m.id) && !wrong.includes(m.id) && time(m.at) < time(hw.at)) m.fixedAt = now;
  capMistakes(student);
  hw.wrong = wrong;
  hw.gradedAt = now;
  student.updatedAt = now;
  if (state.basketHomework?.homework === hid) delete state.basketHomework;
  return hw;
}

// While the basket holds a student's ungraded homework, swaps and removals there update the record,
// so grading lists the handout that was actually printed. Clearing the basket only ends the link.
export function syncHomeworkBasket(prev, next) {
  const link = next.basketHomework;
  if (!link) return false;
  const hw = (next.students || []).find(s => s.id === link.student)?.homework?.find(h => h.id === link.homework);
  if (!hw || hw.gradedAt || !next.basket.length) {
    delete next.basketHomework;
    return true;
  }
  if (prev?.basketHomework?.homework !== link.homework) return false;
  const before = new Set((prev.basket || []).map(b => b.id)), after = next.basket.map(b => b.id);
  const added = after.filter(qid => !before.has(qid)), afterSet = new Set(after);
  const removed = [...before].filter(qid => !afterSet.has(qid));
  if (!added.length && !removed.length && after.filter(qid => hw.ids.includes(qid)).join() === hw.ids.join()) return false;
  const keep = new Set([...hw.ids.filter(qid => !removed.includes(qid)), ...added]);
  hw.ids = after.filter(qid => keep.has(qid));
  hw.redo = list(hw.redo).filter(qid => keep.has(qid));
  if (!hw.ids.length) {
    const student = next.students.find(s => s.id === link.student);
    student.homework = student.homework.filter(h => h !== hw);
    delete next.basketHomework;
  }
  return true;
}

export function renameStudentTag(state, old, next) {
  let changed = 0;
  for (const student of state.students || []) {
    let touched = false;
    if (student.tags?.includes(old)) {
      student.tags = [...new Set(student.tags.map(tag => tag === old ? next : tag))];
      touched = true;
    }
    if (student.mastered?.some(m => m.tag === old)) {
      student.mastered = student.mastered.map(m => m.tag === old ? { ...m, tag: next } : m)
        .filter((m, i, all) => !student.tags?.includes(m.tag) && all.findIndex(x => x.tag === m.tag) === i);
      touched = true;
    }
    for (const h of student.homework || []) if (h.tags?.includes(old)) h.tags = [...new Set(h.tags.map(tag => tag === old ? next : tag))];
    if (touched) changed++;
  }
  return changed;
}
