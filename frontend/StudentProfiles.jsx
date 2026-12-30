import React, { useId, useMemo, useState, useSyncExternalStore } from "react";
import { Button, Checkbox, Empty, Input, Modal, TextArea } from "@douyinfe/semi-ui";
import { IconPlus, IconSearch, IconChevronRight, IconTick, IconRefresh } from "@douyinfe/semi-icons";
import { Select } from "./Select";
import { StudentExcelImport } from "./StudentExcelImport";
import { DisclosureSummary } from "./DisclosureSummary";
import { C, store, taxonomy, notify, confirm, log } from "./store";
import {
  STUDENT_NAME_LIMIT, STUDENT_GROUP_LIMIT, STUDENT_NOTE_LIMIT, HOMEWORK_PER_TAG, HOMEWORK_PER_TAG_MAX,
  studentTagOptions, studentTagFilter, studentTagCounts, openMistakes, mistakeTagCounts, suggestedWeakTags,
  matchesStudent, studentGroups, sortStudents, commonWeakTags, seenQuestions, seededRandom, planHomework, redoCandidates,
  homeworkTitle, upsertStudent, removeStudent, setWeakTag, setQuestionMistakes, setMistakeFixed, addHomework,
  removeHomework, gradeHomework,
} from "./students";

const useData = () => useSyncExternalStore(store.subscribe, store.get);
const none = [];
const day = at => {
  const d = new Date(at);
  return Number.isNaN(d.getTime()) ? "" : `${d.getMonth() + 1}月${d.getDate()}日`;
};
const hue = name => [...String(name)].reduce((sum, ch) => sum + ch.codePointAt(0), 0) % 6;
const Avatar = ({ name, large = false }) => <span aria-hidden="true"
  className={`student-avatar student-avatar--${hue(name)}${large ? " student-avatar--large" : ""}`}>{[...String(name)][0]}</span>;
const homeworkState = hw => !hw.gradedAt ? { tone: "pending", text: "待批改" }
  : hw.wrong?.length ? { tone: "wrong", text: `错 ${hw.wrong.length} 题` } : { tone: "right", text: "全对" };
const groupLabel = group => group || "未分班";

// 录入 · 学生档案: the roster. Profiles open in the shared side sheet.
export function StudentRoster({ openStudent, onMarkHandout }) {
  const s = useData(), students = s.students || none;
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState(null);
  const [focus, setFocus] = useState("");
  const [creating, setCreating] = useState(false);
  const [importing, setImporting] = useState(false);
  const groups = studentGroups(students);
  const activeGroup = groups.some(g => g.group === group) ? group : null;
  const scoped = activeGroup === null ? students : students.filter(x => (x.group || "") === activeGroup);
  const common = commonWeakTags(scoped);
  const activeFocus = common.some(c => c.tag === focus) ? focus : "";
  const list = sortStudents(scoped.filter(x => matchesStudent(x, query) && (!activeFocus || x.tags.includes(activeFocus))));
  const wrongBy = useMemo(() => new Map(students.map(x => [x.id, mistakeTagCounts(x, s.questions)])), [students, s.questions]);
  const sections = activeGroup === null && groups.length > 1
    ? studentGroups(list).map(({ group }) => ({ group, items: list.filter(x => (x.group || "") === group) }))
    : [{ group: null, items: list }];
  const editor = creating && <StudentEditor student={{}} onClose={() => setCreating(false)}
    onSaved={id => { setCreating(false); openStudent(id); }} />;
  const importer = importing && <StudentExcelImport onClose={() => setImporting(false)}
    onSaved={() => { setImporting(false); setQuery(''); setGroup(null); setFocus(''); }} />;
  if (!students.length) return <section className="student-roster" aria-label="学生档案">
    <Empty className="student-empty" title="还没有学生档案"
      description="为学生建档，记下薄弱知识点和错题；按薄弱点一键布置作业，批改后自动积累错题。">
      <Button theme="solid" icon={<IconPlus />} onClick={() => setCreating(true)}>新建学生</Button>
      <Button onClick={onMarkHandout}>标注讲义错题</Button>
      <Button onClick={() => setImporting(true)}>Excel 批量导入</Button>
    </Empty>
    {editor}{importer}
  </section>;
  const filtered = !!query.trim() || activeGroup !== null || !!activeFocus;
  return <section className="student-roster" aria-label="学生档案">
    <div className="student-toolbar">
      <Input prefix={<IconSearch />} showClear placeholder="搜索姓名、班级、薄弱点" aria-label="搜索学生档案"
        value={query} onChange={setQuery} />
      <Button icon={<IconPlus />} onClick={() => setCreating(true)}>新建学生</Button>
      <Button onClick={onMarkHandout}>标注讲义错题</Button>
      <Button onClick={() => setImporting(true)}>Excel 批量导入</Button>
    </div>
    {groups.length > 1 && <div className="student-filters" role="group" aria-label="按班级查看">
      <button type="button" className="student-filter" aria-pressed={activeGroup === null} onClick={() => setGroup(null)}>
        全部<small>{students.length}</small>
      </button>
      {groups.map(g => <button key={g.group} type="button" className="student-filter" aria-pressed={activeGroup === g.group}
        onClick={() => setGroup(activeGroup === g.group ? null : g.group)}>{groupLabel(g.group)}<small>{g.count}</small></button>)}
    </div>}
    {common.length > 0 && <div className="student-common">
      <p className="student-common-title">共性薄弱点{activeGroup !== null ? ` · ${groupLabel(activeGroup)}` : ""}</p>
      <div className="student-chips" role="group" aria-label="共性薄弱点，点按只看相关学生">
        {common.map(c => <button key={c.tag} type="button" className="student-chip is-filter" aria-pressed={activeFocus === c.tag}
          aria-label={`${c.tag}，${c.count} 人`} onClick={() => setFocus(activeFocus === c.tag ? "" : c.tag)}>
          {c.tag}<em aria-hidden="true">{c.count} 人</em>
        </button>)}
      </div>
    </div>}
    <p className="muted student-count" role="status">
      {filtered ? `匹配 ${list.length} 位 / 共 ${students.length} 位学生` : `共 ${students.length} 位学生`}
    </p>
    {sections.map(section => <div key={section.group ?? "all"} className="student-section-group">
      {section.group !== null && <h3 className="student-group-title">{groupLabel(section.group)}<small>{section.items.length} 人</small></h3>}
      <div className="student-grid">
        {section.items.map(student => <StudentCard key={student.id} student={student} wrongBy={wrongBy.get(student.id) || {}}
          linked={s.basketHomework?.student === student.id} onOpen={() => openStudent(student.id)} />)}
      </div>
    </div>)}
    {!list.length && <Empty title="没有匹配的学生" description="换个姓名、班级或薄弱点再试。" />}
    {editor}{importer}
  </section>;
}

function StudentCard({ student, wrongBy, linked, onOpen }) {
  const open = openMistakes(student).length, last = student.homework[0];
  const shown = student.tags.slice(0, 4), more = student.tags.length - shown.length;
  return <button type="button" className="student-card" onClick={onOpen}>
    <span className="student-card-head">
      <Avatar name={student.name} />
      <span className="student-card-name">
        <b>{student.name}</b>
        <span>{[student.group, student.note].filter(Boolean).join(" · ") || "未分班"}</span>
      </span>
      <IconChevronRight aria-hidden="true" />
    </span>
    <span className="student-chips">
      {shown.map(tag => <span key={tag} className="student-chip">{tag}{wrongBy[tag] > 0 && <em>{wrongBy[tag]}</em>}</span>)}
      {more > 0 && <span className="student-chip is-more">+{more}</span>}
      {!shown.length && <span className="student-chip is-more">未记录薄弱点</span>}
    </span>
    <span className="student-card-meta">
      {open > 0 && <span className="is-alert">待订正 {open} 题</span>}
      {linked ? <span>作业组卷中</span> : last ? <span>{day(last.at)}作业{last.gradedAt ? "" : " · 待批改"}</span> : <span>尚未布置作业</span>}
    </span>
  </button>;
}

export function StudentProfile({ id, browse, detail, assignHomework }) {
  const s = useData(), student = s.students?.find(x => x.id === id);
  const [editing, setEditing] = useState(false);
  const [planning, setPlanning] = useState(false);
  const [gradingId, setGradingId] = useState(null);
  const [fixedView, setFixedView] = useState(false);
  const [allMistakes, setAllMistakes] = useState(false);
  const [allHomework, setAllHomework] = useState(false);
  const addLabel = useId();
  if (!student) return <div className="detail-content"><Empty title="学生档案已删除" /></div>;
  const byId = new Map(s.questions.map(q => [q.id, q]));
  const pool = C.filter(s.questions, {}, s.settings);
  const suggestions = suggestedWeakTags(student, s.questions);
  const bank = studentTagCounts(pool, s.questions, student.tags);
  const wrongBy = mistakeTagCounts(student, s.questions);
  const open = openMistakes(student), fixed = student.mistakes.filter(m => m.fixedAt);
  const mistakes = (fixedView ? fixed : open).slice().sort((a, b) =>
    (Date.parse((fixedView ? b.fixedAt : b.last) || b.at) || 0) - (Date.parse((fixedView ? a.fixedAt : a.last) || a.at) || 0));
  const homework = allHomework ? student.homework : student.homework.slice(0, 5);
  const grading = student.homework.find(h => h.id === gradingId);
  const choices = studentTagOptions(s.questions, taxonomy).filter(tag => !student.tags.includes(tag))
    .map(value => ({ label: value, value }));
  const change = (fn, message) => {
    if (store.change(fn) && message) notify(message);
  };
  const setWeak = (tag, status, message) => change(data => setWeakTag(data, id, tag, status), message);
  const canPlan = student.tags.length > 0 || open.length > 0;
  return <>
    <div className="detail-content student-profile">
      <header className="student-profile-head">
        <Avatar name={student.name} large />
        <div>
          <h2>{student.name}</h2>
          <p className="muted">{[student.group || "未分班", student.note].filter(Boolean).join(" · ")}</p>
        </div>
      </header>
      <dl className="student-stats">
        <div><dt>薄弱点</dt><dd>{student.tags.length}</dd></div>
        <div><dt>待订正错题</dt><dd>{open.length}</dd></div>
        <div><dt>布置作业</dt><dd>{student.homework.length}</dd></div>
      </dl>

      <section className="student-section" aria-labelledby={`${addLabel}-weak`}>
        <div className="student-section-head"><h3 id={`${addLabel}-weak`}>薄弱点</h3>
          <span className="muted">点按在题库查看</span></div>
        {student.tags.length > 0 && <ul className="student-rows">
          {student.tags.map(tag => {
            const method = studentTagFilter(s.questions, tag).method;
            return <li key={tag}>
              <button type="button" className="student-row" aria-label={`在题库查看「${tag}」（${bank[tag] || 0} 道）`}
                onClick={() => browse(studentTagFilter(s.questions, tag))}>
                <span className="student-row-title">{tag}{method && <small className="student-badge">解法</small>}</span>
                <span className="student-row-meta">{wrongBy[tag] > 0 && <b>待订正 {wrongBy[tag]} 题 · </b>}题库 {bank[tag] || 0} 道</span>
              </button>
              <Button theme="borderless" icon={<IconTick />} aria-label={`将「${tag}」标为已掌握`}
                onClick={() => setWeak(tag, "mastered", `「${tag}」已标为掌握`)}>掌握</Button>
            </li>;
          })}
        </ul>}
        {!student.tags.length && <p className="muted student-empty-line">还没有薄弱点。添加后可按薄弱点抽题布置作业。</p>}
        <Select className="student-add" aria-label="添加薄弱点" prefix={<IconPlus />} filter allowCreate value={null}
          optionList={choices} placeholder="添加知识点或解法" onChange={tag => tag && setWeak(tag, "weak")} />
        {suggestions.length > 0 && <div className="student-suggest">
          <span className="muted">错题中反复出现</span>
          <div className="student-chips">
            {suggestions.map(x => <button key={x.tag} type="button" className="student-chip is-add"
              aria-label={`加入薄弱点：${x.tag}（${x.count} 道待订正）`} onClick={() => setWeak(x.tag, "weak")}>
              <IconPlus aria-hidden="true" />{x.tag}<em aria-hidden="true">{x.count}</em>
            </button>)}
          </div>
        </div>}
        {student.mastered.length > 0 && <details className="student-mastered">
          <DisclosureSummary>已掌握 {student.mastered.length} 项</DisclosureSummary>
          <ul className="student-rows">
            {student.mastered.map(m => <li key={m.tag}>
              <span className="student-row is-static">
                <span className="student-row-title"><IconTick className="student-done" aria-hidden="true" />{m.tag}</span>
                {m.at && <span className="student-row-meta">{day(m.at)}标为掌握</span>}
              </span>
              <Button theme="borderless" type="tertiary" aria-label={`将「${m.tag}」恢复为薄弱点`}
                onClick={() => setWeak(m.tag, "weak")}>恢复</Button>
            </li>)}
          </ul>
        </details>}
      </section>

      <section className="student-section" aria-labelledby={`${addLabel}-mistakes`}>
        <div className="student-section-head"><h3 id={`${addLabel}-mistakes`}>错题</h3>
          <div className="student-segment" role="group" aria-label="错题状态">
            <button type="button" aria-pressed={!fixedView} onClick={() => setFixedView(false)}>待订正 {open.length}</button>
            <button type="button" aria-pressed={fixedView} onClick={() => setFixedView(true)}>已订正 {fixed.length}</button>
          </div>
        </div>
        {mistakes.length > 0 && <ul className="student-rows">
          {(allMistakes ? mistakes : mistakes.slice(0, 8)).map(m => {
            const q = byId.get(m.id), gone = !q || q.deleted;
            return <li key={m.id}>
              <button type="button" className="student-row" disabled={gone} onClick={() => detail(m.id)}>
                <span className="student-row-title">{!q ? "题目已永久删除" : q.title || "未命名题目"}{q?.deleted && "（在回收站）"}</span>
                <span className="student-row-meta">
                  {m.times > 1 && <b>错 {m.times} 次 · </b>}
                  {[...(q?.tags || []).slice(0, 2), fixedView ? `${day(m.fixedAt)}订正` : `${day(m.last || m.at)}${m.from ? "作业" : "记录"}`].join(" · ")}
                </span>
              </button>
              <Button theme="borderless" type={fixedView ? "tertiary" : "primary"} aria-label={`${fixedView ? "撤销订正" : "标为已订正"}：${q?.title || "题目"}`}
                onClick={() => change(data => setMistakeFixed(data, id, m.id, !fixedView), fixedView ? "已移回待订正" : "已标为订正")}>
                {fixedView ? "撤销" : "订正"}
              </Button>
            </li>;
          })}
        </ul>}
        {mistakes.length > 8 && <Button className="student-more" theme="borderless" onClick={() => setAllMistakes(x => !x)}>
          {allMistakes ? "收起" : `显示全部 ${mistakes.length} 道`}</Button>}
        {!mistakes.length && <p className="muted student-empty-line">{fixedView ? "还没有订正过的错题。"
          : "暂无待订正错题。批改作业时勾选做错的题，或在题目详情「更多」中记为学生错题。"}</p>}
      </section>

      <section className="student-section" aria-labelledby={`${addLabel}-homework`}>
        <div className="student-section-head"><h3 id={`${addLabel}-homework`}>作业记录</h3>
          {student.homework.length > 0 && <span className="muted">点按批改</span>}</div>
        {homework.length > 0 && <ul className="student-rows">
          {homework.map(h => {
            const state = homeworkState(h), linked = s.basketHomework?.homework === h.id;
            return <li key={h.id}>
              <button type="button" className="student-row" onClick={() => setGradingId(h.id)}>
                <span className="student-row-title">{h.title}</span>
                <span className="student-row-meta">{[day(h.at), `${h.ids.length} 题`, h.redo?.length ? `含重做 ${h.redo.length} 题` : ""].filter(Boolean).join(" · ")}</span>
              </button>
              {linked && <span className="homework-status is-linked">组卷中</span>}
              <span className={`homework-status is-${state.tone}`}>{state.text}</span>
            </li>;
          })}
        </ul>}
        {student.homework.length > 5 && <Button className="student-more" theme="borderless" onClick={() => setAllHomework(x => !x)}>
          {allHomework ? "收起" : `显示全部 ${student.homework.length} 次`}</Button>}
        {!student.homework.length && <p className="muted student-empty-line">还没有布置过作业。</p>}
      </section>
    </div>
    <div className="detail-actions" role="group" aria-label="学生档案操作">
      <Button theme="light" onClick={() => setEditing(true)}>编辑档案</Button>
      <Button className="detail-select" theme="solid" disabled={!canPlan} title={canPlan ? undefined : "先添加薄弱点或记录错题"}
        onClick={() => setPlanning(true)}>布置作业</Button>
    </div>
    {editing && <StudentEditor student={student} onClose={() => setEditing(false)} onSaved={() => setEditing(false)} />}
    {planning && <HomeworkPlanner student={student} onClose={() => setPlanning(false)}
      onAssign={(...args) => { setPlanning(false); assignHomework(...args); }} />}
    {grading && <HomeworkGrader student={student} homework={grading} onClose={() => setGradingId(null)}
      onReuse={(...args) => { setGradingId(null); assignHomework(...args); }} />}
  </>;
}

function StudentEditor({ student, onClose, onSaved }) {
  const s = useData(), groupLabel = useId(), tagLabel = useId();
  const [name, setName] = useState(student.name || "");
  const [group, setGroup] = useState(student.group || "");
  const [note, setNote] = useState(student.note || "");
  const [tags, setTags] = useState(student.tags || none);
  const groups = studentGroups(s.students || none).map(g => g.group).filter(g => g && g !== group.trim());
  const choices = studentTagOptions(s.questions, taxonomy, tags).map(value => ({ label: value, value }));
  const save = () => {
    let saved;
    if (!store.change(data => {
      saved = upsertStudent(data, { id: student.id || C.uid(), name, group, note, tags });
      log(data, student.id ? "编辑学生档案" : "新建学生档案", { title: saved.name });
    })) return;
    notify(student.id ? "学生档案已保存" : `已为${saved.name}建档`);
    onSaved(saved.id);
  };
  const remove = async () => {
    if (!(await confirm(`删除${student.name}的档案？`, "薄弱点、错题和作业记录会一并删除；题库、组卷和已保存讲义不受影响。"))) return;
    if (store.change(data => { removeStudent(data, student.id); log(data, "删除学生档案", { title: student.name }); })) {
      notify("学生档案已删除");
      onClose();
    }
  };
  return <Modal className="student-editor" title={student.id ? "编辑学生档案" : "新建学生"} visible
    onCancel={onClose} onOk={save} okText="保存" cancelText="取消" maskClosable={false}>
    <label className="field">
      <span>姓名</span>
      <Input id="student-name" value={name} maxLength={STUDENT_NAME_LIMIT} onChange={setName} placeholder="必填" />
    </label>
    <div className="field">
      <span id={groupLabel}>班级 / 分组</span>
      <Input id="student-group" aria-labelledby={groupLabel} value={group} maxLength={STUDENT_GROUP_LIMIT} onChange={setGroup} placeholder="如：高二(3)班、周六小班" />
      {groups.length > 0 && <div className="student-group-picks" role="group" aria-label="已有班级">
        {groups.map(g => <button key={g} type="button" className="student-chip is-pick" onClick={() => setGroup(g)}>{g}</button>)}
      </div>}
    </div>
    <label className="field">
      <span>备注</span>
      <TextArea id="student-note" value={note} maxLength={STUDENT_NOTE_LIMIT} onChange={setNote} autosize={{ minRows: 1, maxRows: 4 }}
        placeholder="如：目标 120 分；每周三、六上课" />
    </label>
    <div className="field">
      <span id={tagLabel}>薄弱点</span>
      <Select aria-labelledby={tagLabel} multiple filter allowCreate value={tags} optionList={choices}
        onChange={value => setTags(value || none)} placeholder="选择或输入知识点、解法" />
    </div>
    {student.id && <Button className="student-remove" type="danger" theme="borderless" onClick={remove}>删除档案</Button>}
  </Modal>;
}

function Stepper({ label, value, max, onChange }) {
  return <span className="student-stepper" role="group" aria-label={label}>
    <button type="button" aria-label={`减少${label}`} disabled={value <= 0} onClick={() => onChange(value - 1)}>−</button>
    <output aria-label={label}>{value}</output>
    <button type="button" aria-label={`增加${label}`} disabled={value >= max} onClick={() => onChange(value + 1)}>+</button>
  </span>;
}

function HomeworkPlanner({ student, onClose, onAssign }) {
  const s = useData();
  const [counts, setCounts] = useState(() => Object.fromEntries(student.tags.map(tag => [tag, HOMEWORK_PER_TAG])));
  const [avoid, setAvoid] = useState(true);
  const [replace, setReplace] = useState(false);
  const [seed, setSeed] = useState(() => Date.now());
  const pool = useMemo(() => C.filter(s.questions, {}, s.settings), [s.questions, s.settings]);
  const basketIds = replace ? none : s.basket.map(b => b.id);
  const visible = new Set(pool.map(q => q.id));
  const redoOpen = redoCandidates(student).filter(qid => visible.has(qid));
  const redoAll = redoOpen.filter(qid => !basketIds.includes(qid));
  const [redoCount, setRedoCount] = useState(() => Math.min(HOMEWORK_PER_TAG, redoOpen.length));
  const redo = Math.min(redoCount, redoAll.length);
  const seen = seenQuestions(student);
  // The preview is the plan; confirming adds exactly these questions.
  const plan = useMemo(() => planHomework({
    pool, questions: s.questions, tags: student.tags, counts, redo: redoAll, redoCount: redo,
    exclude: basketIds, avoid: avoid ? seen : none, random: seededRandom(seed),
  }), [pool, s.questions, s.basket, student, counts, redo, avoid, replace, seed]);
  const byId = new Map(s.questions.map(q => [q.id, q]));
  const fresh = plan.ids.length - plan.redo.length;
  const uniform = [1, 2, 3].find(n => student.tags.every(tag => counts[tag] === n));
  const submit = () => {
    if (!plan.ids.length) return;
    const hid = C.uid(), title = homeworkTitle(student.name);
    let added = [];
    if (!store.change(data => {
      if (replace) data.basket = [];
      const picked = new Set(data.basket.map(b => b.id));
      const live = new Set(data.questions.filter(q => !q.deleted).map(q => q.id));
      added = plan.ids.filter(qid => live.has(qid) && !picked.has(qid));
      if (!added.length) throw Error("这些题目已在组卷中");
      data.basket.push(...added.map(qid => ({ id: qid, locked: false })));
      addHomework(data, student.id, { id: hid, title, ids: added, tags: plan.rows.filter(r => r.ids.length).map(r => r.tag), redo: plan.redo });
      data.basketHomework = { student: student.id, homework: hid };
      log(data, "布置学生作业", { title: `${student.name} · ${added.length} 道` });
    })) return;
    const short = plan.rows.filter(row => row.ids.length < (counts[row.tag] ?? 0)).map(row => row.tag);
    onAssign(title, replace, `已为${student.name}选入 ${added.length} 道题${short.length ? `；${short.join("、")}可用题不足` : ""}`);
  };
  return <Modal className="homework-planner" title={`布置作业 · ${student.name}`} visible onCancel={onClose}
    onOk={submit} okText="选入组卷" cancelText="取消" okButtonProps={{ disabled: !plan.ids.length }} maskClosable={false}>
    {student.tags.length > 0 && <div className="homework-plan-head">
      <span>按薄弱点抽题</span>
      <span className="homework-presets" role="group" aria-label="每个薄弱点统一抽题">
        每项{[1, 2, 3].map(n => <button key={n} type="button" aria-pressed={uniform === n}
          onClick={() => setCounts(Object.fromEntries(student.tags.map(tag => [tag, n])))}>{n}</button>)}
      </span>
    </div>}
    <ul className="homework-plan" aria-label="抽题计划">
      {plan.rows.map(row => {
        const want = counts[row.tag] ?? 0, short = row.ids.length < want;
        return <li key={row.tag}>
          <span className="homework-plan-label">
            <span>{row.tag}{row.filter.method && <small className="student-badge">解法</small>}</span>
            <small className={short ? "homework-short" : ""}>{short ? `可选 ${row.available} 道，不足 ${want} 道` : `可选 ${row.available} 道`}</small>
          </span>
          <Stepper label={`${row.tag}抽题数`} value={want} max={HOMEWORK_PER_TAG_MAX}
            onChange={n => setCounts(c => ({ ...c, [row.tag]: n }))} />
        </li>;
      })}
      {redoOpen.length > 0 && <li className="homework-plan-redo">
        <span className="homework-plan-label">
          <span>错题重做</span>
          <small>{redoAll.length ? `待订正 ${redoAll.length} 道，先选最早的` : `待订正的 ${redoOpen.length} 道已在组卷中`}</small>
        </span>
        <Stepper label="错题重做数" value={redo} max={redoAll.length} onChange={setRedoCount} />
      </li>}
    </ul>
    <div className="homework-options">
      {seen.length > 0 && <Checkbox checked={avoid} onChange={e => setAvoid(e.target.checked)}>
        避开该生做过的 {seen.length} 道题
      </Checkbox>}
      {s.basket.length > 0 && <Checkbox checked={replace} onChange={e => setReplace(e.target.checked)}>
        先清空当前组卷（{s.basket.length} 道）
      </Checkbox>}
    </div>
    <div className="homework-summary" role="status">
      <strong>将选入 {plan.ids.length} 道题</strong>
      {plan.redo.length > 0 && <span className="muted">新题 {fresh} · 重做 {plan.redo.length}</span>}
      <Button theme="borderless" icon={<IconRefresh />} disabled={!fresh} onClick={() => setSeed(x => x + 1)}>换一批</Button>
    </div>
    {plan.ids.length > 0 && <details className="homework-preview">
      <DisclosureSummary>查看题目</DisclosureSummary>
      <ol>{plan.ids.map(qid => <li key={qid}>{byId.get(qid)?.title || "未命名题目"}
        {plan.redo.includes(qid) && <small className="student-badge">重做</small>}</li>)}</ol>
    </details>}
    <p className="homework-note">
      {replace ? "当前组卷会先清空。" : s.basket.length ? "追加在当前组卷之后，已在组卷中的题不会重复。" : ""}
      选入后可在组卷中换题、排序和导出，修改会同步到这次作业记录。
    </p>
  </Modal>;
}

function HomeworkGrader({ student, homework, onClose, onReuse }) {
  const s = useData();
  const [wrong, setWrong] = useState(homework.wrong || none);
  const byId = new Map(s.questions.map(q => [q.id, q]));
  const earlier = new Set(openMistakes(student).filter(m => (Date.parse(m.at) || 0) < (Date.parse(homework.at) || 0)).map(m => m.id));
  const redo = new Set([...(homework.redo || none), ...homework.ids.filter(qid => earlier.has(qid))]);
  const linked = s.basketHomework?.homework === homework.id;
  const toggle = (qid, on) => setWrong(list => on ? [...new Set([...list, qid])] : list.filter(x => x !== qid));
  const save = () => {
    if (!store.change(data => {
      gradeHomework(data, student.id, homework.id, wrong);
      log(data, "批改学生作业", { title: `${student.name} · 错 ${wrong.length} 道` });
    })) return;
    notify(wrong.length ? `已记录 ${wrong.length} 道错题` : "已批改：全对");
    onClose();
  };
  const reuse = () => {
    let added = [];
    if (!store.change(data => {
      const picked = new Set(data.basket.map(b => b.id));
      const live = new Set(data.questions.filter(q => !q.deleted).map(q => q.id));
      added = homework.ids.filter(qid => live.has(qid) && !picked.has(qid));
      data.basket.push(...added.map(qid => ({ id: qid, locked: false })));
      if (!homework.gradedAt) data.basketHomework = { student: student.id, homework: homework.id };
    })) return;
    onReuse(homework.title, false, added.length ? `已将 ${added.length} 道题放入组卷` : "这些题目已在组卷中");
  };
  const remove = async () => {
    if (!(await confirm("删除这次作业记录？", "批改产生的错题会保留；题库和已保存讲义不受影响。"))) return;
    if (store.change(data => removeHomework(data, student.id, homework.id))) {
      notify("作业记录已删除");
      onClose();
    }
  };
  return <Modal className="homework-grader" title={`批改 · ${homework.title}`} visible onCancel={onClose}
    onOk={save} okText="保存批改" cancelText="取消" maskClosable={false}>
    <p className="homework-note">勾选{student.name}做错的题。重做的错题这次做对，会标为已订正。</p>
    {linked && <p className="homework-note">这份作业仍在组卷中，组卷里的换题、删题会同步到这里。</p>}
    <ol className="grade-list" aria-label="作业题目">
      {homework.ids.map((qid, i) => {
        const q = byId.get(qid), on = wrong.includes(qid);
        return <li key={qid} className={on ? "is-wrong" : ""}>
          <Checkbox checked={on} disabled={!q} onChange={e => toggle(qid, e.target.checked)}>
            <span className="grade-title">{i + 1}. {q?.title || "题目已删除"}</span>
            <span className="grade-meta">{[...(q?.tags || none).slice(0, 2), redo.has(qid) ? "重做" : ""].filter(Boolean).join(" · ")}</span>
          </Checkbox>
        </li>;
      })}
    </ol>
    <p className="homework-summary-line" role="status">做错 {wrong.length} 道 · 做对 {homework.ids.length - wrong.length} 道</p>
    <div className="homework-grader-more">
      <Button theme="borderless" onClick={reuse}>再次放入组卷</Button>
      <Button theme="borderless" type="danger" onClick={remove}>删除记录</Button>
    </div>
  </Modal>;
}

// Question detail → 更多 → 记为学生错题: tick exactly who got this question wrong.
export function MistakeRecorder({ question, onClose }) {
  const s = useData(), students = sortStudents(s.students || none);
  const [picked, setPicked] = useState(() => students.filter(x => openMistakes(x).some(m => m.id === question.id)).map(x => x.id));
  const [query, setQuery] = useState("");
  const shown = students.filter(x => matchesStudent(x, query));
  const save = () => {
    let changed = [];
    if (!store.change(data => {
      changed = setQuestionMistakes(data, question.id, picked);
      if (changed.length) log(data, "记录学生错题", question);
    })) return;
    notify(changed.length ? `已更新 ${changed.length} 位学生的错题` : "错题记录没有变化");
    onClose();
  };
  return <Modal className="mistake-recorder" title="记为学生错题" visible onCancel={onClose} onOk={save}
    okText="保存" cancelText="取消" maskClosable={false}>
    <p className="mistake-recorder-question">{question.title}</p>
    {students.length > 8 && <Input prefix={<IconSearch />} showClear placeholder="搜索姓名或班级" aria-label="搜索学生"
      value={query} onChange={setQuery} />}
    {studentGroups(shown).map(({ group }) => <fieldset key={group} className="mistake-recorder-group">
      <legend>{groupLabel(group)}</legend>
      {shown.filter(x => (x.group || "") === group).map(x => {
        const m = x.mistakes.find(item => item.id === question.id);
        return <Checkbox key={x.id} checked={picked.includes(x.id)}
          onChange={e => setPicked(list => e.target.checked ? [...list, x.id] : list.filter(v => v !== x.id))}>
          {x.name}{m && <small>{m.fixedAt ? "曾错，已订正" : `已记录${m.times > 1 ? ` · 错 ${m.times} 次` : ""}`}</small>}
        </Checkbox>;
      })}
    </fieldset>)}
    {!shown.length && <p className="muted">没有匹配的学生。</p>}
    <p className="muted">已勾选 {picked.length} 位。取消勾选会移除该生这道题的错题记录。</p>
  </Modal>;
}

// Shown in 组卷 while the basket holds a student's ungraded homework.
export function HomeworkBasketBanner() {
  const s = useData(), link = s.basketHomework;
  const student = link && s.students?.find(x => x.id === link.student);
  const hw = student?.homework.find(h => h.id === link.homework);
  if (!hw) return null;
  return <div className="homework-link" role="status">
    <span><b>{student.name}的作业</b><span>换题、删题会同步到作业记录</span></span>
    <Button theme="borderless" size="small" onClick={() => store.change(data => { delete data.basketHomework; })}>结束同步</Button>
  </div>;
}
