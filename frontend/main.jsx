import { methodNames, normalizeMethods } from './methodTaxonomy.cjs';
import { fontFields, normalizeFont, exportFonts } from './fontSettings';
import { questionScore } from './questionScore.js';
import { StagingArea } from './StagingArea';
import { useAISearch } from "./useAISearch";
import { splitChoices } from "./questionLayout";
import { originalImagePaths } from './originalImages.cjs';
import { reviewImportDuplicates } from './DuplicateReview';
import { BatchReview } from "./BatchReview";
import { DisclosureSummary } from "./DisclosureSummary";
import { Onboarding, tutorialSteps } from "./Onboarding";
import { Select } from "./Select";
import { DndContext, PointerSensor, KeyboardSensor, useSensor, useSensors, closestCenter } from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy, sortableKeyboardCoordinates, arrayMove } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {apiURLs, fetchModels, probeModel} from "./api";
import { installPressFeedback } from "./pressFeedback";
import { installQuestionCopy, questionCopyText } from "./questionCopy";
import { version as appVersion } from "../package.json";
import brandIcon from "../app/src/main/res/drawable-nodpi/icon_blue_fold.png";
import React, {
  useState,
  useEffect,
  useSyncExternalStore,
  useRef,
  useId,
} from "react";
import { createRoot } from "react-dom/client";
import { createPortal } from "react-dom";
import {
  Button,
  Input,
  TextArea,
  ImagePreview,
  InputNumber,
  Tag,
  Card,
  Space,
  SideSheet,
  Dropdown,
  Modal,
  Toast,
  Checkbox,
  Switch,
  Tabs,
  TabPane,
  Collapse,
  Typography,
  Empty,
  Banner,
  Pagination,
  Image,
  LocaleProvider,
} from "@douyinfe/semi-ui";
import {
  IconSearch,
  IconPlus,
  IconSetting,
  IconBookStroked,
  IconList,
  IconPieChartStroked,
  IconFilter,
  IconDelete,
  IconRefresh,
  IconLock,
  IconUnlock,
  IconDownload,
  IconClose,
  IconTick,
} from "@douyinfe/semi-icons";
import {
  C,
  store,
  defaults,
  taxonomy,
  kinds,
  notify,
  confirm,
  native,
  nativeAction,
  addBasket,
  removeBasket,
  recycleQuestions,
  restoreQuestions,
  permanentlyDeleteQuestions,
  saveQuestion,
  stageImportedQuestions,
  saveStagedQuestion,
  getAutoTagStatus,
  retryAutoTags,
  getAutoReviewStatus,
  retryAutoReview,
  blankQuestion,
  historyEntry,
  log,
  askAI,
  getJob,
  getAIProgress,
  cancelAI,
  retryAISave,
} from "./store";
import { paperHTML, paperMarkdown, prepareDocx, selectedExportContent } from "./export";
import "./style.css";
import {visibleConfirmedAnalysis} from "./questionLayout";
import {MathText, MathPreview, MathSummary, QuestionText} from "./MathText";
import {MathInput} from "./MathInput";
import {Statistics} from "./Statistics";
import {sourceQuestions, sourceProgress, questionReviewStatus} from "./sourceProgress";
import {sourcePresentation, sourceMatcher} from "./sourceCatalog";
import {PhotoEntry} from "./PhotoEntry";
import {ImageCrop} from "./ImageCrop";
import {diagramPaths, exportDiagramWarning} from "./diagrams";
import {PaperEntry} from "./PaperEntry";
import {StudentRoster, StudentProfile, MistakeRecorder, HomeworkBasketBanner} from "./StudentProfiles";
import {HandoutMistakes, LearningStats} from "./HandoutMistakes";
import {renameStudentTag} from "./students";
import { getPaperTask } from "./paperTask";
import {AIProgress} from "./AIProgress";
import {VariantEditor} from "./VariantEditor";
import {restoreVariant} from "./variants";
import {normalizeAIResult} from "./aiResult";
import {mathCSS, renderMath} from "./math";
const mathStyle=document.createElement("style");mathStyle.textContent=mathCSS;document.head.appendChild(mathStyle);
const aiDisplay = content => {try {const x=normalizeAIResult(C.aiParse(content));return "答案："+(x.answer||"")+"\n"+(x.solution||"")+(x.uncertainty ? "\n不确定项："+x.uncertainty : "");}catch{return content;}};
const displayStem = (text) => (text || "").replace(/^\s*检索摘要[（(]完整条件与选项见原图[）)]\s*[：:]\s*/, "");
const useData = () => useSyncExternalStore(store.subscribe, store.get);
const options = (a) => a.map((x) => ({ label: String(x), value: String(x) }));
const Field = ({ label, children, className = "" }) => {
  const labelId = useId();
  const items = React.Children.toArray(children);
  const isSelect = child => React.isValidElement(child) && child.type === Select;
  // Notes beside a Select must not turn its field back into a wrapping label:
  // label activation would forward a second click and immediately close it.
  const hasSelect = items.some(isSelect);
  const Container = hasSelect ? "div" : "label";
  return <Container className={`field ${className}`}>
    <span id={labelId}>{label}</span>
    {hasSelect ? items.map(child => isSelect(child) ? React.cloneElement(child, {
      "aria-labelledby": child.props["aria-labelledby"] || labelId,
    }) : child) : children}
  </Container>;
};
const Note = ({ children }) => <p className="muted">{children}</p>;
const Blank = ({ text, description, children }) => (
  <Empty title={text} description={description}>
    {children && <Space wrap className="empty-actions">{children}</Space>}
  </Empty>
);
const Tags = ({ items, color = "blue" }) => (
  <Space wrap>
    {items.map((t) => (
      <Tag key={t} color={color}>
        {t}
      </Tag>
    ))}
  </Space>
);
const stamp = (q, { textOnly = false, showPending = true } = {}) => {
  const status = C.reviewStatus(q);
  if (textOnly && (status === "passed" || (!showPending && status === "pending"))) return null;
  const label = {passed: "已通过", pending: "未核验", issue: "存疑", error: "有错误"}[status];
  return <span className={`question-status question-status--${status}`} role="img" aria-label={label} title={label}>
    {!textOnly && <span className={`question-status-dot question-status-dot--${status}`} aria-hidden="true" />}
    {status !== "passed" && <span>{status === "error" ? "错误" : label}</span>}
  </span>;
};
const values = (s, k) =>
  [
    ...new Set(
      s.questions
        .filter((q) => !q.deleted)
        .map((q) => q[k])
        .filter(Boolean),
    ),
  ]
    .sort()
    .reverse();
function Head({ eyebrow, title, description, action }) {
  return (
    <div className="page-head">
      <div>
        <div className="eyebrow">{eyebrow}</div>
        <h1>{title}</h1>
        <Note>{description}</Note>
      </div>
      {action}
    </div>
  );
}
function App() {
  useEffect(installPressFeedback, []);
  useEffect(() => installQuestionCopy(notify), []);
  const s = useData(),
    [page, setPage] = useState("search"),
    [filter, setFilter] = useState({}),
    [samplingFilter, setSamplingFilter] = useState({}),
    [panel, setPanel] = useState(null),
    [draft, setDraft] = useState(null),
    [entryDraft, setEntryDraft] = useState(null),
    [entryView, setEntryView] = useState("import"),
    [savedPapersOpen, setSavedPapersOpen] = useState(false),
    [paperTitle, setPaperTitle] = useState("");
  const [handoutMarking, setHandoutMarking] = useState(null);
  const [statsMode, setStatsMode] = useState("exam");
  const [learningGroup, setLearningGroup] = useState(null);
  const settingsDirty = useRef(false);
  // 题目 and 资料 share the 题库 tab; returning to the tab restores the last view.
  const inBank = page === "search" || page === "sources";
  const bankView = useRef("search");
  useEffect(() => { if (inBank) bankView.current = page; }, [page]);
  // Only a newly initialized library has a pending tutorial. Older libraries
  // remain undisturbed and can open the same walkthrough from Settings.
  const [tutorial, setTutorial] = useState(() => s.onboarding?.status === "pending" ? "first" : null);
  const closeTutorial = status => {
    if (store.get().onboarding?.status === "pending" && !store.change(state => {
      state.onboarding = { version: 1, status };
    })) notify("教程进度未保存。");
    if (status === "completed") {
      if (tutorial === "first") setPanel({ type: "settings", title: "设置" });
      notify("练习完成，请在「AI 接口」填写真实配置。");
    }
    setTutorial(null);
  };
  useEffect(() => {
    // Global toasts belong to the page that produced them, including info-style errors.
    return () => Toast.destroyAll();
  }, [page]);
  const draftRef = useRef(draft), pristine = useRef("");
  const entryRef = useRef(entryDraft), entryPristine = useRef("");
  draftRef.current = draft;
  entryRef.current = entryDraft;
  const hasEntryDraft = !!entryDraft && JSON.stringify(entryDraft) !== entryPristine.current;
  const close = async () => {
    if (panel?.type === "settings" && settingsDirty.current &&
        !(await confirm("放弃接口修改？", "AI 接口有尚未保存的修改，关闭后将丢失。阅读与导出设置已自动保存。")))
      return;
    if (draft && JSON.stringify(draft) !== pristine.current &&
        !(await confirm("放弃编辑？", "尚未保存的修改将丢失。")))
      return;
    setDraft(null);
    if (panel?.type === "paper" && panel.fromSaved) setSavedPapersOpen(true);
    setPanel(panel?.returnTo || null);
  };
  // Questions opened from a source list or a student profile return there when closed.
  const sourceReturn = ["source-questions", "student"].includes(panel?.type) ? panel : panel?.returnTo;
  const openQuestionPanel = next => setPanel({ ...next, ...(sourceReturn ? { returnTo: sourceReturn } : {}) });
  const edit = (q) => {
    if (!q?.version) {
      const next = C.snapshot(q || entryRef.current || blankQuestion());
      if (!entryRef.current || q) entryPristine.current = JSON.stringify(next);
      setEntryDraft(next);
      setEntryView("import");
      setPanel(null);
      setPage("entry");
      window.scrollTo(0, 0);
      return;
    }
    const next = C.snapshot(q || blankQuestion());
    pristine.current = JSON.stringify(next);
    setDraft(next);
    openQuestionPanel({ type: "editor", title: q?.version ? "编辑题目" : "录入新题" });
  };
  const detail = (id, sourceContext) => openQuestionPanel({ type: "detail", title: "题目详情", id, sourceContext });
  useEffect(() => {
    document.documentElement.style.setProperty(
      "--reading-size",
      s.settings.font + "px",
    );
    document.documentElement.style.setProperty("--bank-preview-size", s.settings.bankPreviewFont + "px");
    document.documentElement.style.setProperty("--builder-preview-size", s.settings.builderPreviewFont + "px");
    document.body.classList.toggle("compact", s.settings.compact);
  }, [s.settings.font, s.settings.bankPreviewFont, s.settings.builderPreviewFont, s.settings.compact]);
  useEffect(() => {
    window.goBack = () => {
      const tutorialClose = document.querySelector('[data-onboarding-close]');
      if (tutorialClose) {
        tutorialClose.click();
        return;
      }
      const preview = document.querySelector(
        ".semi-image-preview-header-close",
      );
      if (preview?.getClientRects().length) {
        preview.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
        return;
      }
      const cancel = [
        ...document.querySelectorAll(
          '.semi-modal-content button[aria-label="cancel"]',
        ),
      ]
        .reverse()
        .find((el) => el.getClientRects().length);
      if (cancel) {
        cancel.click();
        return;
      }
      if (panel) close();
      else void (async () => {
        if (page === "entry" && entryRef.current) {
          if (JSON.stringify(entryRef.current) !== entryPristine.current &&
              !(await confirm("放弃录入？", "尚未保存的修改将丢失。切换底部导航可保留草稿。"))) return;
          setEntryDraft(null);
        }
        setPage("search");
      })();
    };
    window.nativeImage = (path) => {
      const target = panel?.type === "editor" ? draftRef.current : entryRef.current;
      if (!target) return notify("编辑窗口已关闭，请重新录入题图");
      const update = panel?.type === "editor" ? setDraft : setEntryDraft;
      update((q) => ({ ...q, images: [...q.images, path] }));
    };
    window.nativeSource = (raw) => {
      try {
        let v = JSON.parse(raw);
        if (
          store.change((s) => {
            s.sources.unshift(v);
            log(s, "导入资料");
          })
        )
          notify("资料已导入，可开始录入单题");
      } catch (e) {
        Toast.error(e.message);
      }
    };
    return () => {
      delete window.goBack;
      delete window.nativeImage;
      delete window.nativeSource;
    };
  }, [panel, draft, page]);
  useEffect(() => {
    if (page === "entry" && !panel && !entryDraft) {
      const next = blankQuestion();
      entryPristine.current = JSON.stringify(next);
      setEntryDraft(next);
    }
  }, [page, panel, entryDraft]);
  const navigate = (p, builderTitle) => {
    if (p === "basket" && (page !== "basket" || builderTitle !== undefined)) {
      setPaperTitle(builderTitle ?? C.paperDate());
    }
    setPage(p);
    window.scrollTo(0, 0);
  };
  // Tapping 题库 from another tab restores its view; tapping it again returns to 题目.
  const openTab = p => navigate(p === "search" && !inBank ? bankView.current : p);
  const isCurrent = p => p === "search" ? inBank : page === p;
  // The roster stays behind a student profile and the questions opened from it.
  const studentPanel = panel?.type === "student" || panel?.returnTo?.type === "student";
  const assignHomework = (title, replace, message) => {
    const nextTitle = replace || !paperTitle.trim() ? title : paperTitle;
    setPanel(null);
    navigate("basket", nextTitle);
    // The closing modal still locks scrolling, and page changes clear toasts.
    setTimeout(() => { window.scrollTo(0, 0); notify(message); }, 0);
  };
  const menu = [
    ["search", "题库", <IconBookStroked aria-hidden="true" />],
    ["basket", "组卷", <IconList aria-hidden="true" />],
    ["entry", "录入", <IconPlus aria-hidden="true" />],
    ["stats", "统计", <IconPieChartStroked aria-hidden="true" />],
  ];
  return (
    <>
      <header className="app-header">
        <div className="brand">
          <img className="brand-mark" src={brandIcon} alt="" width="42" height="42" />
          <div>
            <b>
              MathDesk
            </b>
          </div>
        </div>
        <div className="app-header-actions">
          {inBank && <div className={`bank-view-switch${page === "sources" ? " is-sources" : ""}`} role="group" aria-label="题库视图">
            <button type="button" aria-pressed={page === "search"} onClick={() => navigate("search")}>题目</button>
            <button type="button" aria-pressed={page === "sources"} onClick={() => navigate("sources")}>资料</button>
          </div>}
          <Button
            icon={<IconSetting />}
            aria-label="设置"
            theme="borderless"
            onClick={() => setPanel({ type: "settings", title: "设置" })}
          />
        </div>
      </header>
      <aside className="desktop-nav">
        <div className="eyebrow">工作空间</div>
        {menu.map(([p, t, i]) => (
          <Button
            key={p}
            icon={i}
            theme={isCurrent(p) ? "light" : "borderless"}
            aria-current={isCurrent(p) ? "page" : undefined}
            aria-description={p === "entry" && hasEntryDraft ? "有未保存的录入草稿" : undefined}
            onClick={() => openTab(p)}
          >
            {t}
            {p === "entry" && hasEntryDraft && <span className="entry-draft-badge" aria-hidden="true">草稿</span>}
            {p === "basket" && s.basket.length > 0
              ? " · " + s.basket.length
              : ""}
          </Button>
        ))}
        <div className="sidebar-foot">
          <img className="brand-mark small" src={brandIcon} alt="MathDesk" width="32" height="32" />
          <Note>
            每一道好题
            <br />
            都有自己的位置
          </Note>
          <small>版本 {appVersion}</small>
        </div>
      </aside>
      <main className={`workspace${page === "stats" ? " workspace-stats" : page === "basket" ? " workspace-basket" : page === "search" ? " workspace-search" : ""}`}>
        {page === "search" && (
          <Search
            filter={filter}
            setFilter={setFilter}
            detail={detail}
            edit={edit}
            openRecycle={() => setPanel({ type: "recycle", title: "回收站" })}
          />
        )}
        {page === "basket" && (
          <Basket bankFilter={filter} samplingFilter={samplingFilter} setSamplingFilter={setSamplingFilter} title={paperTitle} setTitle={setPaperTitle} edit={edit} detail={detail} open={setPanel} goSearch={() => navigate("search")} savedOpen={savedPapersOpen} setSavedOpen={setSavedPapersOpen} />
        )}
        {entryDraft && <section className="entry-page" aria-label="录入题目" hidden={page !== "entry" || (!!panel && !studentPanel)}>
          <div className="entry-modes" role="group" aria-label="录入与暂存">
            <button type="button" aria-pressed={entryView === "import"} onClick={() => setEntryView("import")}>录入</button>
            <button type="button" aria-pressed={entryView === "staging"} onClick={() => setEntryView("staging")} className="staging-tab">暂存区<span className="staging-tab-count">（{s.stagedQuestions.length}）</span></button>
            <button type="button" aria-pressed={entryView === "students"} onClick={() => setEntryView("students")}>学生档案</button>
          </div>
          {entryView === "students" && <StudentRoster onMarkHandout={() => setHandoutMarking({})} openStudent={id => setPanel({ type: "student", title: "学生档案", id })} />}
          {entryView === "staging" && <StagingArea edit={q => {
            const next = C.snapshot(q); pristine.current = JSON.stringify(next); setDraft(next);
            setPanel({ type: "editor", title: "编辑暂存题目", staged: true });
          }}/>}
          <div hidden={entryView !== "import"}><Editor
            key={entryDraft.id}
            idPrefix={panel?.type === "editor" ? "entry-" : ""}
            draft={entryDraft}
            setDraft={setEntryDraft}
            onSave={(candidate = entryRef.current) => {
              if (!stageImportedQuestions([candidate])) return false;
              setEntryDraft(null);
              setEntryView("staging");
              notify("题目已暂存，请检查后确认入库");
              return true;
            }}
          /></div>
        </section>}
        {page === "stats" && <Stats mode={statsMode} setMode={setStatsMode} learningGroup={learningGroup} onRecord={() => setHandoutMarking({})} onEdit={id => setHandoutMarking({ id })} detail={detail} browse={next => { setFilter(next); navigate("search"); }} />}
        {page === "sources" && (
          <Sources open={setPanel} onImport={() => navigate("entry")} />
        )}
      </main>
      <nav className="mobile-nav" aria-label="主导航">
        {menu.map(([p, t, i]) => (
          <Button
            key={p}
            icon={i}
            className={isCurrent(p) ? "selected" : ""}
            aria-current={isCurrent(p) ? "page" : undefined}
            aria-description={p === "entry" && hasEntryDraft ? "有未保存的录入草稿" : undefined}
            theme="borderless"
            onClick={() => openTab(p)}
          >
            {t}
            {p === "entry" && hasEntryDraft && <span className="entry-draft-badge" aria-hidden="true">草稿</span>}
            {p === "basket" && s.basket.length ? " · " + s.basket.length : ""}
          </Button>
        ))}
      </nav>
      <SideSheet
        visible={!!panel}
        title={panel?.title}
        width={760}
        onCancel={close}
        maskClosable={false}
        className={`work-sheet ${panel?.type === "paper" ? "paper-reader-sheet" : panel?.type === "settings" ? "settings-sheet" : ["detail", "student"].includes(panel?.type) ? "detail-sheet" : ""}`}
        keepDOM={false}
      >
        {panel?.returnTo && <Button className="source-return" onClick={close}>{panel.returnTo.type === "student" ? "返回学生档案" : "返回资料题目"}</Button>}
        {panel?.type === "detail" && (
          <Detail
            key={panel.id}
            id={panel.id}
            sourceContext={panel.sourceContext}
            edit={edit}
            open={openQuestionPanel}
            close={() => setPanel(panel?.returnTo || null)}
          />
        )}
        {panel?.type === "editor" && draft && (
          <Editor
            key={draft.id}
            draft={draft}
            setDraft={setDraft}
            staged={panel.staged}
            onSave={(candidate = draft) => {
              if (panel.staged) {
                if (!saveStagedQuestion(candidate)) return false;
                setDraft(null); setPanel(null); notify("修改已保存到暂存区"); return true;
              }
              if (saveQuestion(candidate)) {
                const id = candidate.id;
                setDraft(null);
                detail(id);
                notify("题目已保存");
                return true;
              }
              return false;
            }}
          />
        )}
        {panel?.type === "settings" && (
          <Settings dirtyRef={settingsDirty} replayTutorial={() => setTutorial("replay")} />
        )}
        {panel?.type === "source-editor" && <SourceEditor source={panel.source} editQuestion={edit} close={() => setPanel(null)} />}
        {panel?.type === "source-questions" && <SourceQuestionList source={panel.source} status={panel.status} onStatus={status => setPanel({ ...panel, status })} detail={detail} />}
        {panel?.type === "student" && <StudentProfile key={panel.id} id={panel.id} detail={detail} assignHomework={assignHomework}
          browse={next => { setPanel(null); setFilter(next); navigate("search"); }} />}
        {panel?.type === "recycle" && <Recycle />}
        {panel?.type === "tags" && <TagManager />}
        {panel?.type === "audit" && <Audit />}
        {panel?.type === "history" && <History id={panel.id} detail={detail} />}
        {panel?.type === "review" && (
          <Review
            id={panel.id}
            index={panel.index}
            detail={detail}
            edit={edit}
          />
        )}
        {panel?.type === "paper" && <PaperReader key={panel.paper.id} paper={panel.paper} fromSaved={panel.fromSaved} close={close} />}
        {panel?.type === "variant" && <VariantEditor key={panel.id} id={panel.id} replaceInBasket={panel.replaceInBasket} close={() => setPanel(null)} />}
      </SideSheet>
      {handoutMarking && <HandoutMistakes initialRecordId={handoutMarking.id} onClose={() => setHandoutMarking(null)}
        renderQuestion={renderHandoutQuestion} onStatistics={group => {
          setHandoutMarking(null); setLearningGroup(group); setStatsMode("learning"); navigate("stats");
        }} />}
      {tutorial && <ApiTutorial onClose={closeTutorial} />}
    </>
  );
}
const openDeepSeekConsole = () => {
  if (native()?.openDeepSeekConsole) native().openDeepSeekConsole();
  else if (!native()) window.open("https://platform.deepseek.com/api_keys", "_blank", "noopener,noreferrer");
  else notify("请在浏览器打开 platform.deepseek.com/api_keys");
};
// Settings and the tutorial share this form, so practice looks exactly like real use.
function ApiFields({ ids, endpoint, apiKey, model, models, pending, feedback, visionStatus, keyPlaceholder,
  onEndpoint, onKey, onModel, onFetchModels, onTest, onClear, selectProps }) {
  return <>
    <Note>兼容 Chat Completions 协议。</Note>
    <Button className="api-key-link" theme="borderless" data-tour="api-key-link" onClick={openDeepSeekConsole}>
      前往 DeepSeek 开放平台获取 API Key
    </Button>
    <div data-tour="api-endpoint">
      <Field label="Base URL（HTTPS）">
        <Input id={ids.endpoint} value={endpoint} onChange={onEndpoint} disabled={!!pending}
          autoComplete="off" inputMode="url" placeholder="https://…/v1" />
      </Field>
    </div>
    <div data-tour="api-key">
      <Field label="API Key">
        <Input id={ids.key} mode="password" autoComplete="off" value={apiKey} disabled={!!pending}
          onChange={onKey} placeholder={keyPlaceholder} />
      </Field>
    </div>
    <div className="field" data-tour="api-model">
      <span id={`${ids.model}-label`}>模型名称</span>
      <div className="model-picker">
        <Select
          key={JSON.stringify(models)}
          id={ids.model}
          aria-label="模型名称"
          aria-labelledby={`${ids.model}-label`}
          filter allowCreate
          disabled={!!pending}
          optionList={options(models)}
          value={model || undefined}
          placeholder="获取列表后选择，也可输入模型 ID"
          onChange={v => onModel(v || "")}
          onSelect={v => onModel(v || "")}
          {...selectProps}
        />
        <Button data-tour="api-models" disabled={!!pending} loading={pending === "models"} onClick={onFetchModels}>
          获取模型列表
        </Button>
      </div>
    </div>
    <div role="status" aria-live="polite">
      <Note>识图能力：{visionStatus === "supported" ? "已通过测试，可发送题图" : visionStatus === "unconfirmed" ? "未确认，请重新测试" : "尚未探测"}</Note>
      {feedback && <Note>{feedback}</Note>}
    </div>
    <Note>测试会发送文本和自动生成的测试图片，可能产生服务商费用。</Note>
    <Space wrap className="settings-actions">
      <Button data-tour="api-test" theme="solid" disabled={!!pending} loading={pending === "test"} onClick={onTest}>
        保存并测试连接
      </Button>
      <Button disabled={!!pending} type="danger" onClick={onClear}>清除密钥</Button>
    </Space>
  </>;
}
const deepSeekEndpoint = /^https:\/\/api\.deepseek\.com(?:\/v1)?\/?$/;
const practiceModels = ["deepseek-flash", "deepseek-v4-pro"];
// A practice copy of Settings: same sheet, tabs and form, but nothing is saved or sent.
function ApiTutorial({ onClose }) {
  const [step, setStep] = useState(0);
  const [form, setForm] = useState({ endpoint: "", key: "", model: "" });
  const [models, setModels] = useState([]);
  const change = k => v => setForm(f => ({ ...f, [k]: v }));
  const canContinue = [true, deepSeekEndpoint.test(form.endpoint.trim()), !!form.key.trim(), true,
    form.model.trim() === practiceModels[0], true][step];
  useEffect(() => {
    const previousFocus = document.activeElement;
    // Park the original page and any open sheet; their component state stays intact.
    const parked = [...document.body.children].filter(el => el instanceof HTMLElement &&
      !el.querySelector(".onboarding-api") && !el.matches(".onboarding-coach"))
      .map(el => ({ el, inert: el.getAttribute("inert"), hidden: el.getAttribute("aria-hidden") }));
    parked.forEach(({ el }) => { el.setAttribute("inert", ""); el.setAttribute("aria-hidden", "true"); });
    return () => {
      parked.forEach(({ el, inert, hidden }) => {
        inert === null ? el.removeAttribute("inert") : el.setAttribute("inert", inert);
        hidden === null ? el.removeAttribute("aria-hidden") : el.setAttribute("aria-hidden", hidden);
      });
      if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
    };
  }, []);
  return <>
    <SideSheet visible title="设置" width={760} zIndex={3000} motion={false} mask={false}
      maskClosable={false} onCancel={() => onClose("skipped")} keepDOM={false}
      className="work-sheet settings-sheet onboarding-api">
      <div className="settings-layout">
        <Tabs type="line" activeKey="ai">
          <TabPane tab="AI 接口" itemKey="ai">
            <ApiFields
              ids={{ endpoint: "tutorial-api-endpoint", key: "tutorial-api-key", model: "tutorial-api-model" }}
              endpoint={form.endpoint}
              apiKey={form.key}
              model={form.model}
              models={models}
              feedback={models.length ? `已获取 ${models.length} 个模型，请选择后测试连接` : ""}
              keyPlaceholder="尚未配置"
              onEndpoint={change("endpoint")}
              onKey={change("key")}
              onModel={change("model")}
              onFetchModels={() => setModels(practiceModels)}
              onTest={() => {}}
              onClear={() => {}}
              selectProps={{ zIndex: 3100, dropdownClassName: "tutorial-model-options" }}
            />
          </TabPane>
          <TabPane tab="阅读与导出" itemKey="display" />
          <TabPane tab="数据与备份" itemKey="data" />
        </Tabs>
      </div>
    </SideSheet>
    <Onboarding step={step} onClose={onClose} canContinue={canContinue}
      onAction={() => step === tutorialSteps.length - 1 ? onClose("completed") : setStep(value => value + 1)} />
  </>;
}
function QuestionFilters({ filter, setFilter, defaultExpanded = false, showResultCount = true, collapsibleSearch = false, showSearch = true, showFilters = true, toolbarContent }) {
  const s = useData(), [expanded, setExpanded] = useState(defaultExpanded);
  const [savedExpanded, setSavedExpanded] = useState(false);
  const savedFilters = s.savedFilters || [];
  const aiSearch = useAISearch(s, filter, setFilter);
  const change = (k, v) => setFilter({ ...filter, ...(k === "query" ? { includeSpecialNumbers: false } : {}), [k]: v });
  const groups = [
    ["kind", "来源", kinds],
    ["year", "年份", values(s, "year")],
    ["region", "区县", values(s, "region")],
    ["exam", "考试", ["一模", "二模", "高考", "其他"]],
    ["type", "题型", ["选择题", "填空题", "解答题"]],
    [
      "tag",
      "知识点",
      [...new Set([...taxonomy, ...s.questions.flatMap((q) => q.tags)])],
    ],
    ["method", "解法", [...new Set(s.questions.flatMap((q) => q.methods))]],
    ["status", "核验状态", ["未核验", "存疑", "有错误", "已通过"]],
  ];
  const common = groups.filter(([k]) => k === "kind" || k === "year" || k === "tag");
  const advanced = groups.filter(([k]) => k !== "kind" && k !== "year" && k !== "tag");
  const active = [["query", "搜索"], ...groups].filter(([k]) => filter[k]);
  const resultCount = C.filter(s.questions, filter, s.settings).length;
  const filterEntries = [["query", "搜索"], ...groups];
  const cleanFilter = value => ({ ...Object.fromEntries(filterEntries.filter(([k]) => value[k]).map(([k]) => [k, value[k]])), ...(value.aiSearch ? { aiSearch: true } : {}) });
  const filterLabel = value => filterEntries.filter(([k]) => value[k]).map(([k, label]) => `${label}：${value[k]}`).join(" · ") || "全部题目";
  const saveFilter = () => {
    const value = cleanFilter(filter);
    setSavedExpanded(true);
    if (savedFilters.some(item => JSON.stringify(cleanFilter(item.filter)) === JSON.stringify(value))) {
      notify("该筛选已保存");
      return;
    }
    if (store.change(data => {
      data.savedFilters ??= [];
      data.savedFilters.push({ id: crypto.randomUUID(), filter: value });
    })) notify("已保存常用筛选");
  };
  const renderFilter = ([k, label, a]) => (
    <Field key={k} label={<span id={`filter-${k}-label`}>{label}</span>}>
      <Select
        aria-labelledby={`filter-${k}-label`}
        filter showClear placeholder={"全部" + label}
        value={filter[k] || undefined} optionList={options(a)}
        onChange={(v) => change(k, v || "")}
      />
    </Field>
  );
  return (
      <div className="search-box">
        <div className={`search-toolbar${showSearch ? "" : " search-toolbar-filters-only"}`}>
          {toolbarContent}
          {showSearch && (!collapsibleSearch || expanded) && <Input
            id="query"
            size="large"
            prefix={<IconSearch />}
            showClear
            placeholder={filter.aiSearch ? "描述你想找的题目" : "搜索题目 / 标签（空格分隔）"}
            suffix={<label className="ai-search-toggle"><span>AI</span><Switch aria-label="AI 搜索" checked={!!filter.aiSearch} onChange={v => setFilter({ ...filter, aiSearch: v, aiMatch: null })} /></label>}
            aria-label="搜索题目或标签，多个关键词用空格分隔，支持拼音"
            value={filter.query || ""}
            onChange={(v) => change("query", v)}
          />}
          {showFilters && <Button
            theme="borderless"
            icon={<IconFilter />}
            onClick={() => { setExpanded(!expanded); setSavedExpanded(false); }}
            aria-expanded={expanded}
            aria-label={collapsibleSearch ? "抽题筛选条件" : "筛选"}
            aria-controls="question-filter-panel"
          >
            {collapsibleSearch ? `${expanded ? "收起" : "展开"}筛选${active.length ? `（${active.length}）` : ""}` : "筛选"}
          </Button>}
        </div>
        {showSearch && filter.aiSearch && <div className="ai-search-status" role={aiSearch.error ? "alert" : "status"} aria-live="polite">
          {aiSearch.message || '用自然语言搜索；描述和标签目录会发送至设置中的 AI 服务。'}
          {aiSearch.error && <Button size="small" theme="borderless" onClick={aiSearch.retry}>重试</Button>}
        </div>}
        {(!collapsibleSearch || expanded) && ((showResultCount && expanded) || active.length > 0) && <div className="filter-summary">
          {showResultCount && <span role="status">匹配 {resultCount} 道题</span>}
          {active.length > 0 && <div className="filter-chips" aria-label="当前筛选条件">
            {active.map(([k, label]) => <button key={k} type="button"
              aria-label={`移除${label}筛选：${filter[k]}`} onClick={() => change(k, "")}>
              <span>{label}：{filter[k]}</span><IconClose aria-hidden="true" />
            </button>)}
          </div>}
          {active.length > 0 && <Button size="small" theme="borderless" onClick={() => setFilter({})}>清除全部</Button>}
        </div>}
        {showFilters && expanded && (
          <div id="question-filter-panel" className="filter-section">
            <div className="filter-grid">{common.map(renderFilter)}</div>
            <details className="advanced-filters">
              <DisclosureSummary>更多条件{advanced.some(([k]) => filter[k]) ? "（已设置）" : ""}</DisclosureSummary>
              <div className="filter-grid">{advanced.map(renderFilter)}</div>
            </details>
            <Space wrap className="filter-actions">
              <Button onClick={saveFilter}>保存筛选</Button>
              <Button aria-expanded={savedExpanded} onClick={() => setSavedExpanded(!savedExpanded)}>
                常用筛选
              </Button>
              <Button theme="solid" onClick={() => { setExpanded(false); setSavedExpanded(false); }}>收起筛选</Button>
            </Space>
            {savedExpanded && <div className="saved-filters" aria-label="常用筛选列表">
              {!savedFilters.length && <p role="status">暂无常用筛选，设置条件后点击「保存筛选」。</p>}
              {savedFilters.map(item => <div className="saved-filter-row" key={item.id}>
                <Button className="saved-filter-apply" theme="borderless" onClick={() => {
                  setFilter({ ...item.filter, aiSearchNonce: Date.now() });
                  notify("已应用常用筛选");
                }}>{filterLabel(item.filter)}</Button>
                <Button theme="borderless" type="danger" aria-label={`删除常用筛选：${filterLabel(item.filter)}`}
                  onClick={() => {
                    if (store.change(data => { data.savedFilters = data.savedFilters.filter(value => value.id !== item.id); })) notify("已删除常用筛选");
                  }}>删除</Button>
              </div>)}
            </div>}
          </div>
        )}
      </div>
  );
}
function BatchCheckbox({ children, indeterminate = false, className = "", ...props }) {
  return <label className={`batch-checkbox ${className}`} aria-disabled={props.disabled || undefined}>
    <input type="checkbox" {...props} aria-checked={indeterminate ? "mixed" : props.checked}
      ref={input => { if (input) input.indeterminate = indeterminate; }} />
    <span>{children}</span>
  </label>;
}
function Search({ filter, setFilter, detail, edit, openRecycle }) {
  const s = useData(), [visibleCount, setVisibleCount] = useState(20);
  const [managing, setManaging] = useState(false), [selected, setSelected] = useState(new Set());
  const [deleting, setDeleting] = useState(false), deletingRef = useRef(false);
  const qs = C.filter(s.questions, filter, s.settings);
  const loadMoreRef = useRef(null);
  const visibleQuestions = qs.slice(0, visibleCount);
  const hasMore = visibleCount < qs.length;
  const selectedIds = qs.filter(q => selected.has(q.id)).map(q => q.id);
  const hasSelection = selectedIds.length > 0;
  const selectionMode = managing || hasSelection;
  useEffect(() => {
    document.body.classList.toggle("has-question-selection", hasSelection);
    return () => document.body.classList.remove("has-question-selection");
  }, [hasSelection]);
  useEffect(() => {
    const target = loadMoreRef.current;
    if (!hasMore || !target) return;
    let requested = false;
    const loadMore = () => {
      if (requested) return;
      requested = true;
      setVisibleCount(count => count + 20);
    };
    // Older WebViews must still load without a mobile button.
    if (typeof IntersectionObserver === "undefined") {
      let frame;
      const check = () => {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => {
          const rect = target.getBoundingClientRect();
          if (rect.top <= window.innerHeight + 160 && rect.bottom >= 0) loadMore();
        });
      };
      document.addEventListener("scroll", check, { capture: true, passive: true });
      window.addEventListener("resize", check);
      check();
      return () => {
        cancelAnimationFrame(frame);
        document.removeEventListener("scroll", check, true);
        window.removeEventListener("resize", check);
      };
    }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) loadMore();
    }, { rootMargin: "0px 0px 160px 0px" });
    observer.observe(target);
    return () => observer.disconnect();
  }, [hasMore, visibleCount, filter]);
  useEffect(() => {
    const visible = new Set(C.filter(s.questions, filter, s.settings).map(q => q.id));
    setSelected(previous => {
      const next = new Set([...previous].filter(id => visible.has(id)));
      return next.size === previous.size ? previous : next;
    });
  }, [s.questions, filter, s.settings.hideSpecialNumbers]);
  const changeFilter = next => { setFilter(next); setVisibleCount(20); setSelected(new Set()); };
  const toggle = (ids, checked) => setSelected(previous => {
    const next = new Set(previous);
    ids.forEach(id => checked ? next.add(id) : next.delete(id));
    return next;
  });
  const pickSelected = () => {
    if (deletingRef.current || !selectedIds.length) return;
    const ids = new Set(selectedIds);
    let added = 0;
    if (!store.change(data => {
      const picked = new Set(data.basket.map(b => b.id));
      const questions = C.filter(data.questions, filter, data.settings).filter(q => ids.has(q.id) && !picked.has(q.id));
      added = questions.length;
      data.basket.push(...questions.map(q => ({ id: q.id, locked: false })));
    })) return;
    setSelected(new Set());
    setManaging(false);
    notify(added ? `已选入 ${added} 道题${added < ids.size ? `，另 ${ids.size - added} 道已在组卷中` : ""}` : "所选题目已全部在组卷中");
  };
  const deleteSelected = async () => {
    if (deletingRef.current || !selectedIds.length) return;
    const ids = [...selectedIds], idSet = new Set(ids);
    const basketCount = s.basket.filter(b => idSet.has(b.id)).length;
    const hiddenCount = ids.length - visibleQuestions.filter(q => idSet.has(q.id)).length;
    deletingRef.current = true;
    setDeleting(true);
    try {
      if (!(await confirm(`删除所选 ${ids.length} 道题？`,
        `${hiddenCount ? `包含尚未滚动到的 ${hiddenCount} 道。` : ""}题目将移入回收站，可在题库的「回收站」中恢复。${basketCount ? `其中 ${basketCount} 道会同时从组卷中移除。` : ""}已保存讲义不受影响。`))) return;
      const count = recycleQuestions(ids);
      if (count === null) return;
      setSelected(new Set());
      notify(count ? `已将 ${count} 道题移入回收站` : "所选题目已不在题库中");
    } finally {
      deletingRef.current = false;
      setDeleting(false);
    }
  };
  return (
    <div className={`question-bank${hasSelection ? " has-selection" : ""}`}>
      <QuestionFilters filter={filter} setFilter={changeFilter} showResultCount={false} showFilters={false} />
      <div className={`question-management${selectionMode ? " is-managing" : ""}`}>
        {selectionMode ? <>
          <BatchCheckbox className="question-select-all" aria-label={`全选 ${qs.length} 道题`}
            checked={!!qs.length && selectedIds.length === qs.length}
            indeterminate={selectedIds.length > 0 && selectedIds.length < qs.length}
            disabled={deleting || !qs.length}
            onChange={e => setSelected(e.target.checked ? new Set(qs.map(q => q.id)) : new Set())}>
            全选
          </BatchCheckbox>
          <span className="question-management-count" role="status">已选 {selectedIds.length} 道</span>
          <div className="question-management-actions">
            <Button theme="borderless" disabled={deleting}
              onClick={() => { if (hasSelection) pickSelected(); else setManaging(false); }}>完成</Button>
          </div>
        </> : <>
          <span className="question-management-count" role="status">共 {qs.length} 道题</span>
          <div className="question-management-actions">
            <BatchReview filter={filter} />
            <Button theme="borderless" onClick={openRecycle}>
              回收站{s.questions.some(q => q.deleted) ? ` (${s.questions.filter(q => q.deleted).length})` : ""}
            </Button>
            <Button theme="borderless" disabled={!qs.length}
              onClick={() => { setManaging(true); setSelected(new Set()); }}>批量管理</Button>
          </div>
        </>}
      </div>
      <div className="question-grid">
        {visibleQuestions.map((q) => {
          const images = originalImagePaths(q);
          const useImages = s.settings.bankPreviewMode === 'image';
          const showBankPreview = !useImages || images.length > 0 || s.settings.bankMissingImage !== 'hide';
          return <Card key={q.id} data-copy-question={questionCopyText(q)} className={`question-card${C.specialNumber(q) ? " is-special-number" : ""}${selected.has(q.id) ? " is-batch-selected" : ""}`}>
            <div className="card-top">
              <button className="question-title" onClick={() => detail(q.id)}>
                {q.title || "未命名题目"}
              </button>
              <div className="question-header-action">
                {stamp(q, { textOnly: true, showPending: false })}
                <BatchCheckbox className="question-batch-check" checked={selected.has(q.id)} disabled={deleting}
                  aria-label={`选择题目：${q.title || "未命名题目"}`}
                  onChange={e => toggle([q.id], e.target.checked)} />
              </div>
            </div>
            {showBankPreview && <div className="question-bank-preview">
              {useImages && images.length ? images.map((path, index) => <React.Fragment key={path}>
                <img src={path} loading="lazy" alt={`第 ${q.number || '未编号'} 题预览图 ${index + 1}`} onError={e => { e.currentTarget.hidden = true; e.currentTarget.nextElementSibling.hidden = false; }} />
                <span hidden className="muted">预览图无法加载，请打开题目查看原件。</span>
              </React.Fragment>) : <MathSummary text={displayStem(q.stem)} separateChoices />}
            </div>}
            <div className="question-tags-meta" aria-label="题目标签">
              {[...new Set(q.tags)].map(tag => <Tag key={'tag-' + tag} color="blue">{tag}</Tag>)}
              {q.year && <Tag color="grey">{q.year}年</Tag>}
              {q.exam && <Tag color="grey">{q.exam}</Tag>}
              {q.region && <Tag color="grey">{q.region}</Tag>}
              {q.number && <Tag color={C.specialNumber(q) ? 'red' : 'grey'}>第 {q.number} 题</Tag>}
            </div>
            {s.settings.bankAnswerExpanded === true && <div className="card-answer-panel"><AnswerContent q={q} /></div>}
          </Card>;
        })}
      </div>
      {!qs.length && (
        <Blank
          text="没有找到匹配题目"
          description={Object.values(filter).some(Boolean) ? "可以减少关键词、清除搜索条件，或把这道题录入题库。" : "题库里还没有题目，可以先录入一道。"}
        >
          {Object.values(filter).some(Boolean) && <Button onClick={() => changeFilter({})}>清除搜索条件</Button>}
          <Button theme="solid" icon={<IconPlus />} onClick={() => edit()}>录入题目</Button>
        </Blank>
      )}
      {!!qs.length && <div className="question-load-more" ref={loadMoreRef}>
        <span className="muted question-load-count" role="status">已显示 {visibleQuestions.length} / {qs.length} 道题</span>
        {hasMore ? <Button className="question-load-button" onClick={() => setVisibleCount(count => count + 20)}>加载更多</Button>
          : <span className="muted">已加载全部题目</span>}
      </div>}

      {hasSelection && <div className="question-selection-actions" role="region" aria-label="题库批量操作">
        <Button theme="solid" disabled={deleting} onClick={pickSelected}>选入 ({selectedIds.length})</Button>
        <Button type="danger" theme="light" loading={deleting} onClick={deleteSelected}>删除 ({selectedIds.length})</Button>
        <Button theme="borderless" disabled={deleting} onClick={() => { setSelected(new Set()); setManaging(false); }}>取消选择</Button>
      </div>}
    </div>
  );
}
function QuestionActions({ onDraw, showPreview, setShowPreview, showImages, setShowImages, hasSelection }) {
  return (
    <>
      <div className={`section-line question-toolbar builder-bottom-toolbar${hasSelection ? " has-selection" : ""}`} role="region" aria-label="组卷显示与抽题">
        <label className="preview-toggle">
          <span>预览</span>
          <Switch size="small" aria-label="预览题目" checked={showPreview} onChange={setShowPreview} />
        </label>
        <label className="preview-toggle">
          <span>原图</span>
          <Switch size="small" aria-label="题目原图" checked={showImages} onChange={setShowImages} />
        </label>
        <Button
          icon={<IconRefresh />}
          onClick={onDraw}
        >
          随机抽题
        </Button>
      </div>
    </>
  );
}
function QuestionPicker({ targetId, bankFilter, samplingFilter, setSamplingFilter, close }) {
  const s = useData(), [filter, setFilter] = useState({ ...samplingFilter });
  const scopeFor = value => {
    const keys = [...new Set([...Object.keys(value), ...Object.keys(bankFilter)])];
    if (!Object.values(value).some(Boolean)) return "all";
    return keys.every(key => (value[key] || "") === (bankFilter[key] || "")) ? "bank" : "custom";
  };
  const [scope, setScope] = useState(() => scopeFor(samplingFilter));
  const available = C.filter(s.questions, filter, s.settings).filter(
    q => !s.basket.some(b => b.id === q.id),
  );
  const [count, setCount] = useState(() => Math.max(1, Math.min(5, available.length)));
  const changeFilter = (next, nextScope = scopeFor(next)) => {
    setFilter(next);
    setScope(nextScope);
    const remaining = C.filter(s.questions, next, s.settings).filter(
      q => !s.basket.some(b => b.id === q.id),
    ).length;
    setCount(current => Math.max(1, Math.min(Number(current) || 1, remaining)));
  };
  const replacing = Boolean(targetId);
  const validCount = Number.isInteger(count) && count > 0 && count <= available.length;
  return (
      <Modal
        className="question-picker"
        title={replacing ? "换题" : "随机抽题"}
        visible
        onCancel={close}
        okText={replacing ? "确认换题" : "抽题并选入"}
        okButtonProps={{ disabled: replacing ? !available.length : !validCount }}
        onOk={() => {
          try {
            if (!available.length || (!replacing && !validCount)) return;
            const selected = C.sample(available, replacing ? 1 : count);
            if (
              store.change((s) => {
                if (replacing) {
                  const index = s.basket.findIndex(b => b.id === targetId);
                  if (index < 0 || s.basket[index].locked) throw Error("题目已移除或锁定，请重新选择");
                  s.basket[index] = { id: selected[0].id, locked: false };
                } else {
                  s.basket.push(...selected.map(q => ({ id: q.id, locked: false })));
                }
              })
            ) {
              setSamplingFilter({ ...filter });
              close();
              notify(replacing ? "已换题" : `已抽取 ${selected.length} 道题，未重复`);
            }
          } catch (e) {
            Toast.error(e.message);
          }
        }}
      >
        {!replacing && <div className="picker-count"><Field label="抽题数量">
          <InputNumber
            aria-label="抽题数量"
            min={1}
            max={Math.max(1, available.length)}
            disabled={!available.length}
            value={count}
            onChange={setCount}
          />
          {available.length > 0 && !validCount && <Note>请输入 1–{available.length} 之间的整数。</Note>}
        </Field></div>}
        <p className="picker-availability" role="status">可抽取 {available.length} 道<span>已排除组卷中的题目；存疑和错误题仍可抽取。</span></p>
        <div className="picker-scope-label">抽题范围</div>
        <div className="picker-scope" role="group" aria-label="抽题范围">
          <button type="button" aria-pressed={scope === "all"} onClick={() => changeFilter({}, "all")}>全部题库</button>
          <button type="button" aria-label="沿用题库当前筛选" aria-pressed={scope === "bank"} onClick={() => changeFilter({ ...bankFilter }, "bank")}>题库当前筛选</button>
          {scope === "custom" && <button type="button" aria-pressed="true">自定义</button>}
        </div>
        {!available.length && <Note>当前范围没有可用题目，请调整条件或选择「全部题库」。</Note>}
        <QuestionFilters filter={filter} setFilter={changeFilter} collapsibleSearch showResultCount={false} />
        <Note>抽题条件独立保存，不会修改题库筛选。</Note>
      </Modal>
  );
}
function SolutionImages({ paths = [], label }) {
  const [index, setIndex] = useState(null);
  if (!paths.length) return null;
  return <><div className="solution-images">{paths.map((path, i) => <button type="button" className="question-image-scroll" key={path} aria-label={`放大查看${label} ${i + 1}`} onClick={() => setIndex(i)}><span className="question-image"><img src={path} alt={`${label} ${i + 1}`}/></span></button>)}</div>
    <ImagePreview src={paths} currentIndex={index ?? 0} visible={index !== null} onVisibleChange={visible => { if (!visible) setIndex(null); }} onChange={setIndex}/></>;
}
function AnswerContent({ q }) {
  return <>
      <h3 className="answer-section-title">答案</h3>
      <MathText text={q.answer || (q.answerImages?.length ? "" : q.answerAvailability === "not-provided" ? (q.answerAvailabilityNote || "原卷未附参考答案") : "待补充")} />
      <SolutionImages paths={q.answerImages} label="原卷答案" />
      <h3 className="answer-section-title">原解析</h3>
      <MathText text={q.analysis?.trim() || (q.analysisImages?.length ? "" : "无")} />
      <SolutionImages paths={q.analysisImages} label="原卷解析" />
      <h3 className="answer-section-title">AI解析</h3>
      <MathText text={visibleConfirmedAnalysis(q.confirmedAnalysis || "").trim() || "无"} />
  </>;
}
function AnswerAnalysis({ q, expanded }) {
  return <Collapse key={`${q.id}-${expanded}`} className="question-answer-panel"
    lazyRender motion={false} defaultActiveKey={expanded ? ["answer"] : []}>
    <Collapse.Panel itemKey="answer" header="答案解析">
      <AnswerContent q={q} />
    </Collapse.Panel>
  </Collapse>;
}
function QuestionContent({ q, showText = true, showImages = true, interactive = true }) {
  const [imageIndex, setImageIndex] = useState(null);
  const [diagramIndex, setDiagramIndex] = useState(null);
  const diagrams = diagramPaths(q);
  const images = originalImagePaths(q);
  const ImageControl = interactive ? "button" : "div";
  return <>
    {["issue", "error"].includes(q.review?.status) && <Banner type="warning" description={<MathText text={(C.reviewStatus(q) === "error" ? "核验发现有错误：" : "核验后存疑：") + (q.review.issue || "请查看核验解析并判断是否采用此题。")} />} />}
    {q.reviewUpdateAvailable && <Banner type="warning" description="此题内容已有修改，未自动套用内置核验结果；请按修改后的内容重新复核。" />}
    {showText && (q.contentMode !== "source-image" || q.showTranscription) && <QuestionText text={displayStem(q.stem)}>
      {diagrams.length > 0 && <div className="question-diagrams">
        {diagrams.map((path, i) => <ImageControl className="question-diagram" key={path}
          {...(interactive ? { type: "button", "aria-label": `放大查看题目配图 ${i + 1}`, onClick: () => setDiagramIndex(i) } : {})}>
          <img src={path} alt={`题目配图 ${i + 1}`} /></ImageControl>)}
        {interactive && <ImagePreview src={diagrams} currentIndex={diagramIndex ?? 0} visible={diagramIndex !== null}
          onVisibleChange={visible => { if (!visible) setDiagramIndex(null); }} onChange={setDiagramIndex}/>}
      </div>}
      {q.needsDiagram && !diagrams.length && <Note>配图尚未单独提取，请对照原图；可在「编辑题目」中提取配图。</Note>}
    </QuestionText>}
    {showImages && images.length > 0 && <>
      {images.map((p, i) => <ImageControl className="question-image-scroll" key={p}
        {...(interactive ? { type: "button", "aria-label": `放大查看原题图片 ${i + 1}`, onClick: () => setImageIndex(i) } : {})}>
        <span className="question-image"><img src={p} alt="原题图片" /></span>
      </ImageControl>)}
      {interactive && <ImagePreview src={images} currentIndex={imageIndex ?? 0} visible={imageIndex !== null}
        onVisibleChange={(visible) => { if (!visible) setImageIndex(null); }}
        onChange={setImageIndex} />}
    </>}
    {showImages && !images.length && <div className="original-image-unavailable"><Note>{/\.docx?$/i.test(q.sourcePath || '') ? '尚未保存本题的单题原图，请打开原始 Word 按题号核对。' : '此题暂无原图'}</Note>
      {q.sourcePath && interactive && <Button onClick={() => nativeAction("openSource", q.sourcePath, q.sourceFile || "原件")}>打开原件{q.number ? ` · 第 ${q.number} 题` : ''}</Button>}
    </div>}
  </>;
}
function Detail({ id, sourceContext, edit, open, close }) {
  const s = useData(),
    canonical = s.questions.find((q) => q.id === id),
    q = sourceContext ? sourceQuestions(sourceContext.source, s.questions).find(item =>
      item.id === id && String(item.number) === String(sourceContext.number)) : canonical,
    [follow, setFollow] = useState(""),
    [collapsedReplies, setCollapsedReplies] = useState([]),
    [moreVisible, setMoreVisible] = useState(false),
    [recording, setRecording] = useState(false),
    [, tick] = useState(0);
  useEffect(() => {
    let fn = () => tick((x) => x + 1);
    window.addEventListener("ai-status", fn);
    window.addEventListener("auto-tags-status", fn);
    window.addEventListener("auto-review-status", fn);
    return () => { window.removeEventListener("ai-status", fn); window.removeEventListener("auto-tags-status", fn); window.removeEventListener("auto-review-status", fn); };
  }, []);
  if (!q) return <Blank text="题目不存在" />;
  const selection = s.basket;
  const selected = selection.some((b) => b.id === id);
  const autoTags = getAutoTagStatus(q);
  const autoReview = getAutoReviewStatus(q);
  return (
    <>
      <div className="detail-content">
      <h2 className="question-detail-title"><span>{q.title}</span>{stamp(q)}</h2>
      <Note>{q.source}</Note>
      {q.paperImport && <div role="status" className="auto-review-status">
        {["pending", "running"].includes(autoReview?.status) ? <p>正在逐题核验答案，可离开此页，完成后自动更新状态…</p>
          : autoReview?.status === "error" ? <><p>答案核验未完成：{autoReview.error}</p><Button onClick={() => retryAutoReview(q.id)}>重试答案核验</Button></>
          : q.review?.origin === "ai-import" ? <Button onClick={() => retryAutoReview(q.id)}>重新核验答案</Button>
          : !q.review && <Button onClick={() => retryAutoReview(q.id)}>核验答案</Button>}
      </div>}
      <QuestionContent q={q} />
      <div className="detail-knowledge">
        {autoTags && ["pending", "running", "error"].includes(autoTags.status) && <div className="auto-tag-status" role="status">
          {autoTags.status === "error" ? <><p>自动标注未完成：{autoTags.error}</p><Button onClick={() => retryAutoTags(q.id)}>重试知识点标注</Button></> : <p>正在自动标注知识点…</p>}
        </div>}
        <div className="knowledge-tags">
          {q.tags.map((tag) => <Tag key={`knowledge-${tag}`} color="blue">{tag}</Tag>)}
        </div>
      </div>
      <AnswerAnalysis q={q} expanded={s.settings.answerExpanded !== false} />
      <Card className="section-card question-ai">
        <svg className="question-ai-icon" viewBox="0 0 24 24" role="img" aria-label="AI 教学助手">
          <defs>
            <linearGradient id="question-ai-star" x1="0" y1="0" x2="1" y2="1">
              <stop stopColor="#4285f4" />
              <stop offset="1" stopColor="#a56bdb" />
            </linearGradient>
          </defs>
          <path fill="url(#question-ai-star)" d="M12 1C13.5 8 16 10.5 23 12C16 13.5 13.5 16 12 23C10.5 16 8 13.5 1 12C8 10.5 10.5 8 12 1Z" />
        </svg>
        <div className="ai-actions">
          {[
            ["solve", "高中知识重解"],
            ["analyze", "分析原解法"],
            ["another", "另一种解法"],
          ].map(([mode, label]) => (
            <Button
              key={mode}
              disabled={!!getJob()}
              onClick={() => askAI(q, mode)}
            >
              {label}
            </Button>
          ))}
        </div>
        <div className="question-ai-follow">
          <Input
            aria-label="继续追问"
            value={follow}
            onChange={setFollow}
            placeholder="继续追问，例如：第三步为什么成立？"
          />
          <Button
            className="question-ai-send"
            aria-label="发送追问"
            title="发送追问"
            icon={<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m22 2-7 20-4-9-9-4 20-7Z" />
              <path d="M22 2 11 13" />
            </svg>}
            disabled={!!getJob()}
            onClick={() => askAI(q, "follow", follow)}
          />
        </div>
        <AIProgress progress={getAIProgress(id)} onCancel={cancelAI}
          onSaveRetry={getAIProgress(id)?.result && !getJob() ? retryAISave : undefined} />
        <Collapse
          activeKey={(q.ai || []).map((_, i) => `${id}:${i}`).filter(key => !collapsedReplies.includes(key))}
          onChange={keys => setCollapsedReplies((q.ai || []).map((_, i) => `${id}:${i}`).filter(key => !keys.includes(key)))}
        >
          {[...(q.ai || [])].reverse().map((a, i) => (
            <Collapse.Panel
              key={`${id}:${q.ai.length - 1 - i}`}
              itemKey={`${id}:${q.ai.length - 1 - i}`}
              header={a.mode + " · " + a.model}
            >
              <Note>
                {new Date(a.at).toLocaleString()} · 基于 v{a.version} ·{" "}
                {a.accepted ? "已确认" : "待审核"}
              </Note>
              <MathText text={aiDisplay(a.content)}/>
              <Button
                onClick={() =>
                  open({
                    type: "review",
                    title: "审核 AI 候选",
                    id,
                    index: q.ai.length - 1 - i,
                  })
                }
              >
                审核并采用
              </Button>
            </Collapse.Panel>
          ))}
        </Collapse>
      </Card>
      </div>
      <div className="detail-actions" role="group" aria-label="题目操作">
        <Dropdown trigger="custom" position="topLeft" visible={moreVisible}
          onVisibleChange={setMoreVisible} onClickOutSide={() => setMoreVisible(false)}
          closeOnEsc onEscKeyDown={() => setMoreVisible(false)}
          render={<Dropdown.Menu className="detail-more-menu">
            <Dropdown.Item onClick={() => {
              setMoreVisible(false);
              open({ type: "variant", title: "AI 变式题", id, replaceInBasket: selected });
            }}>AI 变式</Dropdown.Item>
            {s.students?.length > 0 && <Dropdown.Item onClick={() => {
              setMoreVisible(false);
              setRecording(true);
            }}>记为学生错题</Dropdown.Item>}
            {q.sourcePath && <Dropdown.Item onClick={() => {
              setMoreVisible(false);
              nativeAction("openSource", q.sourcePath, q.sourceFile || "原件");
            }}>打开原件</Dropdown.Item>}
            {q.answerSourcePath && <Dropdown.Item onClick={() => {
              setMoreVisible(false);
              nativeAction("openSource", q.answerSourcePath, q.answerSourceFile);
            }}>打开答案原件</Dropdown.Item>}
            <Dropdown.Item onClick={() => {
              setMoreVisible(false);
              open({ type: "history", title: "版本记录", id });
            }}>版本记录</Dropdown.Item>
            <Dropdown.Divider />
            <Dropdown.Item type="danger" icon={<IconDelete />} onClick={async () => {
              setMoreVisible(false);
              if (await confirm("移入回收站？", "已保存讲义会保留。"))
                if (recycleQuestions([id]) !== null) close();
            }}>移入回收站</Dropdown.Item>
          </Dropdown.Menu>}>
          <span><Button theme="borderless" type="tertiary" aria-haspopup="menu" aria-expanded={moreVisible}
            onClick={() => setMoreVisible(visible => !visible)}>更多</Button></span>
        </Dropdown>
        <Button theme="light" onClick={() => edit(canonical)}>编辑题目</Button>
        <Button className="detail-select" theme="solid" aria-pressed={selected}
          title={selected ? "再次点击取消选入" : "选入选题篮"}
          onClick={() => selected ? removeBasket(id) : addBasket(id)}>
          {selected ? `已选入（共 ${selection.length} 题）` : "选入"}
        </Button>
      </div>
      {recording && <MistakeRecorder question={q} onClose={() => setRecording(false)} />}
    </>
  );
}
function Editor({ draft: q, setDraft, onSave, idPrefix = "", staged = false }) {
  const [photoBusy, setPhotoBusy] = useState(false);
  const [entryMode, setEntryMode] = useState(q.version ? "manual" : "paper");
  const [crop, setCrop] = useState(null),
    [pdf, setPdf] = useState(false),
    [pdfPage, setPdfPage] = useState(1);
  const set = (k, v) => {
    if (!photoBusy) setDraft((q) => ({ ...q, [k]: v, ...(k === "methods" ? { methodTaxonomy: { ...q.methodTaxonomy, revision: null } } : {}), ...(["stem","images"].includes(k)?{mathStatus:"pending"}:{}) }));
  };
  const manualCheck = useRef(null);
  useEffect(() => () => manualCheck.current?.abort(), []);
  const saveManual = async () => {
    if (photoBusy || manualCheck.current) return;
    if (q.version || !q.photoImport) { onSave(); return; }
    const controller = new AbortController(); manualCheck.current = controller;
    setPhotoBusy(true);
    try {
      const checked = await reviewImportDuplicates([q], { signal: controller.signal, onProgress: notify });
      if (checked?.questions.length) onSave(checked.questions[0]);
      else if (checked) notify('已跳过相似题，未入库');
    } catch (e) { notify('未入库：' + e.message); }
    finally { manualCheck.current = null; setPhotoBusy(false); }
  };
  const text = (k, label, multi = false) => multi && ["stem", "answer", "analysis", "confirmedAnalysis"].includes(k) ? (
    <MathInput id={idPrefix + k} label={label} value={q[k] || ""} onChange={v => set(k, v)} disabled={photoBusy}/>
  ) : (
    <Field label={label}>
      {multi ? (
        <TextArea
          id={idPrefix + k}
          value={q[k] || ""}
          onChange={(v) => set(k, v)}
          autosize={{ minRows: 3, maxRows: 10 }}
        />
      ) : (
        <Input id={idPrefix + k} value={q[k] || ""} onChange={(v) => set(k, v)} />
      )}
    </Field>
  );
  return (
    <>
      {!q.version && <>
        <div className="entry-modes" role="group" aria-label="录入方式">
          {/* 暂停新题手动录入；下方表单仅保留给已有题目的编辑。 */}
          <button type="button" aria-pressed={entryMode === "photo"} disabled={photoBusy} onClick={() => setEntryMode("photo")}>上传图片</button>
          <button type="button" aria-pressed={entryMode === "paper"} disabled={photoBusy} onClick={() => setEntryMode("paper")}>上传试卷</button>
        </div>
        <div hidden={entryMode !== "paper"}><PaperEntry /></div>
        <div hidden={entryMode !== "photo"}>
          <PhotoEntry draft={q} setDraft={setDraft} onSave={onSave} onBusy={setPhotoBusy} />
        </div>
      </>}
      {!!q.version && <fieldset className="editor-fields" disabled={photoBusy} inert={photoBusy ? '' : undefined}>
      {text("title", "标题 / 简短描述")}
      {text("stem", "题干与选项", true)}
      <details className="formula-help">
        <DisclosureSummary>公式输入帮助</DisclosureSummary>
        <p>行内公式用 $...$ 或 \(...\)，独立公式用 $$...$$ 或 \[...\]。输入后会显示排版预览，保存时检查公式语法；原图可用于核对。</p>
      </details>
      <h3>原题图片</h3>
      <div className="editor-images">
        {q.images.map((p, i) => (
          <Card key={p}>
            <Image src={p} width="100%" alt="题图" />
            <Space wrap>
              <Button disabled={(q.diagrams || []).length >= 8} onClick={() => setCrop({ path: p, diagram: true })}>提取配图</Button>
              <Button onClick={() => setCrop({ path: p, index: i })}>裁剪题图</Button>
              <Button
                type="danger"
                onClick={() =>
                  set(
                    "images",
                    q.images.filter((_, n) => n !== i),
                  )
                }
              >
                移除此图
              </Button>
            </Space>
          </Card>
        ))}
      </div>
      <Space wrap>
        <Button
          icon={<IconPlus />}
          onClick={() => nativeAction("pick", "image")}
        >
          从相册添加题图
        </Button>
        {q.sourcePath?.endsWith(".pdf") && (
          <Button onClick={() => setPdf(true)}>从原卷导入一页</Button>
        )}
      </Space>
      {(q.diagrams || []).length > 0 && <section className="editor-diagrams" aria-label="题目配图">
        <h3>题目配图</h3>
        <p className="muted">配图随题干显示并用于讲义导出。可调整裁剪范围，保留完整图形与标注。</p>
        {(q.diagrams || []).map((d, i) => <Card key={d.path}>
          <Image src={d.path} width="100%" alt={`题目配图 ${i + 1}`} />
          <Space wrap>
            <Button onClick={() => setCrop({ path: d.source, bounds: d.bounds, diagram: true, index: i })}>调整配图 {i + 1}</Button>
            <Button type="danger" onClick={() => set('diagrams', q.diagrams.filter((_, n) => n !== i))}>移除配图 {i + 1}</Button>
          </Space>
        </Card>)}
      </section>}
      <details className="editor-section">
      <DisclosureSummary>来源与题型</DisclosureSummary>
      <div className="form-grid">
        <Field label="题目来源类别">
          <Select
            id={idPrefix + "kind"}
            disabled={photoBusy}
            value={q.kind}
            optionList={options(kinds)}
            onChange={(v) => set("kind", v)}
          />
        </Field>
        <Field label="题型">
          <Select
            id={idPrefix + "type"}
            disabled={photoBusy}
            value={q.type}
            optionList={options(["选择题", "填空题", "解答题"])}
            onChange={(v) => set("type", v)}
          />
        </Field>
        {text("year", "年份")}
        {text("region", "地区 / 区县")}
        <Field label="考试">
          <Select
            value={q.exam}
            disabled={photoBusy}
            optionList={options(["一模", "二模", "高考", "其他"])}
            onChange={(v) => set("exam", v)}
          />
        </Field>
        {text("number", "原卷题号")}
        <Field label="本题分值">
          <Input id={idPrefix + "score"} type="number" min={0.1} max={150} step={0.1}
            value={q.score ?? ""} disabled={photoBusy}
            placeholder={questionScore(q) === null ? "待补充" : `原题 ${questionScore(q)} 分`}
            onChange={v => set("score", v)} />
          <p className="muted">填写整道题的总分值；留空时使用原卷或题干明确标注的分值。</p>
        </Field>
      </div>
      {text("source", "试卷名 / 来源")}
      </details>
      <details className="editor-section">
      <DisclosureSummary>答案与解析</DisclosureSummary>
      {text("answer", "简明答案", true)}
      {text("analysis", "原资料解析", true)}
      {text("confirmedAnalysis", "核验解析", true)}
      {q.paperImport && <Field label="导入待确认问题">
        <TextArea id={idPrefix + "import-uncertainty"} value={q.paperImport.uncertainty || ""}
          onChange={v => set("paperImport", { ...q.paperImport, uncertainty: v })}
          autosize={{ minRows: 2, maxRows: 8 }} />
        <p className="muted">核对原卷并修正内容后，可更新或清空这里的疑点。保存后请重新核验答案。</p>
      </Field>}
      </details>
      <details className="editor-section">
      <DisclosureSummary>知识点与解法</DisclosureSummary>
      <Field label="知识点（可输入自定义标签）">
        <Select
          multiple
          disabled={photoBusy}
          filter
          allowCreate
          value={q.tags}
          optionList={options([...new Set([...taxonomy, ...q.tags])])}
          onChange={(v) => set("tags", v)}
          placeholder="选择或输入知识点"
        />
      </Field>
      <Field label="解法标签（标准目录）">
        <Select id={idPrefix + "methods"} aria-label="解法标签" multiple filter
          disabled={photoBusy} value={normalizeMethods(q.methods).methods}
          optionList={options(methodNames)} placeholder="选择实际使用的关键方法"
          onChange={(v) => set("methods", v)} />
        <Note>通常选择 1–3 个关键方法；具体步骤写在分类依据中。</Note>
        {!!q.methodTaxonomy?.unresolvedMethods?.length && <Note>
          待归类的原标签：{q.methodTaxonomy.unresolvedMethods.join("、")}。请从标准目录选择。
        </Note>}
        {q.methodTaxonomy?.status === 'pending' && <Note>解法待标注：{q.methodTaxonomy.reason || '尚无足够依据确定具体方法。'}</Note>}
      </Field>
      {text("evidence", "分类依据 / 关键步骤", true)}
      </details>
      <details className="editor-section">
        <DisclosureSummary>备注</DisclosureSummary>
        {text("note", "备注", true)}
      </details>
      <div className="sticky-actions">
        <Button theme="solid" block disabled={photoBusy} onClick={saveManual}>
          {staged ? "保存暂存修改" : "保存题目"}
        </Button>
      </div>
      </fieldset>}
      {crop !== null && (
        <ImageCrop
          path={crop.path}
          initialBounds={crop.bounds}
          diagram={crop.diagram}
          onCancel={() => setCrop(null)}
          onSave={(path, bounds) => {
            if (crop.diagram) setDraft(q => {
              const diagrams = [...(q.diagrams || [])], item = { path, source: crop.path, bounds };
              if (crop.index === undefined) diagrams.push(item); else diagrams[crop.index] = item;
              return { ...q, diagrams, needsDiagram: true };
            });
            else set('images', q.images.map((p, i) => i === crop.index ? path : p));
            setCrop(null);
          }}
        />
      )}
      <Modal
        title="从 PDF 原卷导入"
        visible={pdf}
        okText="导入题图"
        onCancel={() => setPdf(false)}
        onOk={() => {
          if (Number.isInteger(pdfPage) && pdfPage > 0) {
            nativeAction("pdfPage", q.sourcePath, pdfPage);
            setPdf(false);
          } else notify("请输入有效页码");
        }}
      >
        <Note>导入整页后，使用裁剪工具保留完整单题。</Note>
        <InputNumber
          min={1}
          value={pdfPage}
          onChange={setPdfPage}
          aria-label="原卷页码"
        />
      </Modal>
    </>
  );
}
function SortableBasketCard({ id, index, children }) {
  const { setNodeRef, setActivatorNodeRef, attributes, listeners, transform, transition, isDragging } = useSortable({ id });
  return <div ref={setNodeRef} className={isDragging ? "basket-sortable is-dragging" : "basket-sortable"}
    style={{ transform: CSS.Transform.toString(transform), transition }}>
    {children(<button ref={setActivatorNodeRef} type="button" className="basket-drag-handle"
      {...attributes} {...listeners} aria-label={`拖拽排序：第 ${index + 1} 题`} title="拖拽排序；空格拾起，方向键移动，空格放下">
      <span aria-hidden="true">⠿</span>
    </button>)}
  </div>;
}
function Basket({ bankFilter, samplingFilter, setSamplingFilter, title, setTitle, edit, detail, open, goSearch, savedOpen, setSavedOpen }) {
  const s = useData(),
    [picker, setPicker] = useState(null),
    [spacing, setSpacing] = useState(s.settings.spacing);
  // Settings opens over the mounted builder, so a changed default must reach it.
  // Opening settings without changing the default preserves the local override.
  useEffect(() => setSpacing(s.settings.spacing), [s.settings.spacing]);
  const exportContent = selectedExportContent(s.settings.builderExportContent);
  const canSave = s.basket.length > 0 && exportContent.length > 0;
  const showPreview = s.settings.builderShowPreview === true;
  const showImages = s.settings.builderShowImages === true;
  const setShowPreview = value => store.change(state => { state.settings.builderShowPreview = value; });
  const setShowImages = value => store.change(state => { state.settings.builderShowImages = value; });
  const [removed, setRemoved] = useState([]);
  const [managing, setManaging] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [batchPending, setBatchPending] = useState(false);
  const selected = s.basket.filter(b => selectedIds.includes(b.id));
  const hasSelection = selected.length > 0;
  const selectionMode = managing || hasSelection;
  const allSelectedLocked = hasSelection && selected.every(b => b.locked);
  useEffect(() => {
    setSelectedIds(ids => ids.every(id => s.basket.some(b => b.id === id))
      ? ids : ids.filter(id => s.basket.some(b => b.id === id)));
  }, [s.basket]);
  useEffect(() => {
    document.body.classList.toggle("has-question-selection", hasSelection);
    return () => document.body.classList.remove("has-question-selection");
  }, [hasSelection]);
  const finishManaging = () => { setManaging(false); setSelectedIds([]); };
  const lockSelected = () => {
    if (!selected.length || batchPending) return;
    const ids = new Set(selected.map(b => b.id)), locked = !allSelectedLocked;
    if (store.change(state => state.basket.forEach(b => { if (ids.has(b.id)) b.locked = locked; })))
      notify(`已${locked ? "锁定" : "解锁"} ${ids.size} 道题`);
  };
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const reorder = ({ active, over }) => {
    if (!over || active.id === over.id) return;
    store.change(state => {
      const from = state.basket.findIndex(b => b.id === active.id);
      const to = state.basket.findIndex(b => b.id === over.id);
      if (from >= 0 && to >= 0) state.basket = arrayMove(state.basket, from, to);
    });
  };
  const removeItems = ids => {
    const basket = store.get().basket;
    const entries = basket.flatMap((item, index) => ids.includes(item.id)
      ? [{ item: { ...item }, index, before: basket[index - 1]?.id, after: basket[index + 1]?.id }] : []);
    if (!entries.length) return false;
    if (store.change(state => { state.basket = state.basket.filter(b => !ids.includes(b.id)); })) {
      setRemoved(history => [...history, entries]);
      return true;
    }
    return false;
  };
  const removeSelected = async () => {
    if (!selected.length || batchPending) return;
    const ids = selected.map(b => b.id);
    setBatchPending(true);
    try {
      if (await confirm(`从组卷中删除 ${ids.length} 道题？`, "仅从当前组卷移除，题库和已保存讲义不受影响。删除后可撤销。")) {
        if (removeItems(ids)) finishManaging();
      }
    } finally { setBatchPending(false); }
  };
  const undoRemove = () => {
    const entries = removed.at(-1);
    if (!entries) return;
    if (store.change(state => {
      for (const entry of entries) {
        if (state.basket.some(b => b.id === entry.item.id)) continue;
        if (!state.questions.some(q => q.id === entry.item.id && !q.deleted)) throw Error("该题已不在题库中，请先从回收站恢复");
        const after = state.basket.findIndex(b => b.id === entry.after);
        const before = state.basket.findIndex(b => b.id === entry.before);
        const index = after >= 0 ? after : before >= 0 ? before + 1 : Math.min(entry.index, state.basket.length);
        state.basket.splice(index, 0, entry.item);
      }
    })) setRemoved(history => history.slice(0, -1));
  };
  const currentPaper = () => ({
    id: C.uid(),
    title: title.trim() || C.paperDate(),
    spacing: Math.max(0, Math.min(10, Math.floor(Number(spacing) || 0))),
    exportContent: [...exportContent],
    at: new Date().toISOString(),
    questions: C.snapshot(s.basket.map(b => s.questions.find(q => q.id === b.id)).filter(Boolean)),
  });
  const openPaper = (paper, fromSaved = false) => {
    setSavedOpen(false);
    open({ type: "paper", title: "讲义阅读", paper, fromSaved });
  };
  const make = async (format) => {
    if (!s.basket.length) return notify("请先选择题目");
    if (!exportContent.length) return notify("请至少选择一项讲义内容");
    const p = currentPaper();
    const { questions } = p;
    const missing = questions.filter((q) => !q.answer && !q.answerImages?.length).length;
    if (
      exportContent.includes("answers") && missing &&
      !(await confirm(
        "部分答案待补充",
        `${missing} 道题尚未填写答案，继续保存或导出？`,
      ))
    )
      return;
    setTitle(p.title);
    p.dailyNumber = C.nextPaperNumber(store.get());
    if (
      !store.change((s) => {
        s.papers.unshift(p);
        s.paperCounters ??= {};
        s.paperCounters[C.paperDate(new Date(p.at))] = p.dailyNumber;
        log(s, "保存讲义");
      })
    )
      return;
    if (format === "save") notify("已保存题目版本与顺序" + (C.reviewWarning(questions) ? `；请留意：${C.reviewWarning(questions)}` : ""));
    else exportPaper(p, format);
  };
  return (
    <>
      <Modal title="导出讲义" visible={exportOpen} onCancel={() => setExportOpen(false)}
        footer={<Button aria-label="cancel" onClick={() => setExportOpen(false)}>取消</Button>}>
        <div className="export-format-options">
          {[["docx", "Word"], ["pdf", "PDF"], ["md", "Markdown（.md）"]].map(([format, label]) =>
            <Button key={format} size="large" disabled={!canSave} onClick={() => {
              setExportOpen(false);
              make(format);
            }}>导出 {label}</Button>
          )}
        </div>
      </Modal>
      {picker && <QuestionPicker targetId={picker.targetId} bankFilter={bankFilter}
        samplingFilter={samplingFilter} setSamplingFilter={setSamplingFilter} close={() => setPicker(null)} />}
      <div className="builder-layout">
        <Card className="builder-config">
          <HomeworkBasketBanner />
          <div className="builder-config-heading">
            <label htmlFor="paperTitle">讲义名称</label>
            <Button theme="borderless" size="small" onClick={() => setSavedOpen(true)}>已保存讲义 ({s.papers.length})</Button>
          </div>
          <Input id="paperTitle" aria-label="讲义名称" value={title} placeholder="自动填入当天日期，可修改讲义名称" onChange={setTitle} />
          <details className="builder-settings">
          <DisclosureSummary>讲义设置</DisclosureSummary>
          <div className="builder-settings-fields">
          <Field label="每题留白行数" className="spacing-field">
            <InputNumber
              id="spacing"
              aria-label="每题留白行数"
              min={0}
              max={10}
              precision={0}
              value={spacing}
              onChange={setSpacing}
            />
          </Field>
          <div className="export-flow" role="group" aria-label="导出内容">
            {[["questions", "题目"], ["answers", "答案"], ["analysis", "解析"]].map(([value, label]) =>
              <label key={value}><input type="checkbox" name="exportContent" value={value} checked={exportContent.includes(value)}
                onChange={event => {
                  const checked = event.target.checked;
                  store.change(state => {
                    const selected = selectedExportContent(state.settings.builderExportContent);
                    state.settings.builderExportContent = checked ? [...selected, value] : selected.filter(key => key !== value);
                  });
                }} />{label}</label>
            )}
          </div>
          </div>
          </details>
          {C.reviewWarning(s.basket.map(b => s.questions.find(q => q.id === b.id))) && <Banner type="warning" description={`请留意：${C.reviewWarning(s.basket.map(b => s.questions.find(q => q.id === b.id)))}。可继续保存或导出。`} />}
          <Space wrap className="export-actions">
            <Button icon={<IconBookStroked aria-hidden="true" />} disabled={!canSave} onClick={() => openPaper(currentPaper())}>
              打开讲义
            </Button>
            <Button
              theme="solid"
              icon={<IconDownload />}
              disabled={!canSave}
              onClick={() => setExportOpen(true)}
            >
              导出
            </Button>
            <Button disabled={!canSave} onClick={() => make("save")}>
              保存讲义
            </Button>
          </Space>
        </Card>
        <div className={`basket-list${hasSelection ? " has-selection" : ""}`}>
          {!!s.basket.length && <div className={`question-management${selectionMode ? " is-managing" : ""}`}>
            {selectionMode ? <>
              <BatchCheckbox className="question-select-all" aria-label={`全选 ${s.basket.length} 道题`}
                checked={selected.length === s.basket.length}
                indeterminate={hasSelection && selected.length < s.basket.length}
                disabled={batchPending}
                onChange={e => setSelectedIds(e.target.checked ? s.basket.map(b => b.id) : [])}>
                全选
              </BatchCheckbox>
              <span className="question-management-count" role="status">已选 {selected.length} 道</span>
              <div className="question-management-actions">
                <Button theme="borderless" disabled={batchPending} onClick={finishManaging}>完成</Button>
              </div>
            </> : <>
              <span className="question-management-count" role="status">共 {s.basket.length} 道题</span>
              <div className="question-management-actions">
                <Button theme="borderless" onClick={() => { setManaging(true); setSelectedIds([]); }}>批量管理</Button>
              </div>
            </>}
          </div>}
          {removed.length > 0 && <div className="basket-undo" role="status">
            <span>已移除 {removed.reduce((count, entries) => count + entries.length, 0)} 道题</span>
            <Button onClick={undoRemove}>撤销移除</Button>
          </div>}
          {!s.basket.length && (
            <Blank text="还没有选题" description="到题库逐题选入，或打开「随机抽题」设置范围并抽取。">
              <Button theme="solid" onClick={goSearch}>去题库选题</Button>
            </Blank>
          )}
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={reorder}
            accessibility={{ screenReaderInstructions: { draggable: "按空格拾起题目，使用上下方向键调整顺序，再按空格放下，按 Escape 取消。" },
              announcements: {
                onDragStart: () => "已拾起题目。",
                onDragOver: ({ over }) => over ? `移动到第 ${s.basket.findIndex(b => b.id === over.id) + 1} 题的位置。` : "已离开排序区域。",
                onDragEnd: ({ over }) => over ? `排序完成，位于第 ${s.basket.findIndex(b => b.id === over.id) + 1} 题。` : "未更改排序。",
                onDragCancel: () => "已取消排序。",
              } }}>
          <SortableContext items={s.basket.map(b => b.id)} strategy={verticalListSortingStrategy}>
          {s.basket.map((b, i) => {
            const q = s.questions.find((q) => q.id === b.id);
            if (!q) return null;
            const displayImages = showImages && originalImagePaths(q).length > 0;
            return (
              <SortableBasketCard key={b.id} id={b.id} index={i}>{handle => (
              <Card className={`basket-card${selectedIds.includes(b.id) ? " is-batch-selected" : ""}`}
                data-copy-question={questionCopyText(q)}
                onClick={e => {
                  if (!e.currentTarget.contains(e.target) || e.target.closest("button, a, input, label, summary, [role='button']")) return;
                  detail(q.id);
                }}>
                {handle}
                <div className="basket-title">
                  <span className="number">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <div>
                    <button
                      type="button"
                      className="question-title"
                      onClick={() => detail(q.id)}
                    >
                      {q.title}
                    </button>
                    <Note>{q.source}</Note>
                    {q.variant && <Tag color="violet">AI 变式</Tag>}
                  </div>
                  {stamp(q, { textOnly: true })}
                  <BatchCheckbox className="question-batch-check" checked={selectedIds.includes(b.id)}
                    disabled={batchPending} aria-label={`选择第 ${i + 1} 题`}
                    onChange={e => setSelectedIds(ids => e.target.checked ? [...ids, b.id] : ids.filter(id => id !== b.id))} />
                </div>
                {!showPreview && !displayImages && (!showImages || s.settings.builderMissingImage !== 'hide') && <MathSummary text={displayStem(q.stem)} separateChoices />}
                {(showPreview || displayImages) && <div className="basket-preview-content">
                  <QuestionContent q={q} showText={showPreview} showImages={displayImages} />
                </div>}
                {s.settings.builderAnswerExpanded === true && <div className="card-answer-panel"><AnswerContent q={q} /></div>}
                <Space wrap className="basket-actions">
                  <Button
                    icon={b.locked ? <IconLock /> : <IconUnlock />}
                    title={b.locked ? "解锁后可换题、生成变式或恢复原题" : "锁题后不参与换题、生成变式或恢复原题"}
                    aria-pressed={Boolean(b.locked)}
                    onClick={() =>
                      store.change((s) => (s.basket[i].locked = !b.locked))
                    }
                  >
                    {b.locked ? "解锁" : "锁题"}
                  </Button>
                  <Button
                    icon={<IconRefresh />}
                    disabled={b.locked}
                    onClick={() => setPicker({ targetId: b.id })}
                  >
                    换题
                  </Button>
                  <Button disabled={b.locked}
                    onClick={() => open({ type: "variant", title: "AI 变式题", id: q.id })}>AI 变式</Button>
                  {q.variant && <Button disabled={b.locked} onClick={() => {
                    if (store.change(s => { const original = restoreVariant(s, q.id); log(s, "组卷恢复原题", original); })) notify("已恢复原题，变式仍保留在题库");
                  }}>恢复原题</Button>}
                  <Button
                    type="danger"
                    theme="light"
                    icon={<IconDelete aria-hidden="true" />}
                    aria-label="移除"
                    title="移除题目"
                    onClick={() => removeItems([b.id])}
                  />
                </Space>
              </Card>
              )}</SortableBasketCard>
            );
          })}
          </SortableContext>
          </DndContext>
        </div>
      </div>
      {hasSelection && <div className="question-selection-actions basket-selection-actions" role="region" aria-label="组卷批量操作">
        <Button type="danger" theme="light" loading={batchPending} onClick={removeSelected}>删除 ({selected.length})</Button>
        <Button icon={allSelectedLocked ? <IconUnlock /> : <IconLock />} disabled={batchPending} onClick={lockSelected}>
          {allSelectedLocked ? "解锁" : "锁题"} ({selected.length})
        </Button>
        <Button theme="borderless" disabled={batchPending} onClick={() => setSelectedIds([])}>取消选择</Button>
      </div>}
      <QuestionActions onDraw={() => setPicker({})} hasSelection={hasSelection}
        showPreview={showPreview} setShowPreview={setShowPreview}
        showImages={showImages} setShowImages={setShowImages} />
      {savedOpen && <Modal title="已保存讲义" visible width={560} className="saved-papers-dialog"
        onCancel={() => setSavedOpen(false)}
        footer={<Button aria-label="cancel" onClick={() => setSavedOpen(false)}>关闭</Button>}>
      {!s.papers.length && <Note>导出或「保存讲义」后的讲义会保存在这里，可直接打开阅读或重新导出。</Note>}
      <div className="saved-papers-list">
        {s.papers.map((p) => (
          <Card key={p.id} className="saved-paper-card">
            <div className="saved-paper-heading">
              <div>
                <h3>{p.title}</h3>
                <p className="saved-paper-meta">
                  {p.questions.length} 道 · {new Date(p.at).toLocaleString("zh-CN", {
                    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false,
                  })}
                </p>
              </div>
              <Button
                type="danger"
                theme="borderless"
                icon={<IconDelete aria-hidden="true" />}
                aria-label="删除"
                title="删除讲义"
                onClick={async () => {
                  if (
                    await confirm(
                      "删除讲义？",
                      "此操作无法撤销，题库题目会保留。",
                    )
                  )
                    store.change(
                      (s) => (s.papers = s.papers.filter((x) => x.id !== p.id)),
                    );
                }}
              />
            </div>
            {C.reviewWarning(p.questions) && <p className="saved-paper-warning">请留意：{C.reviewWarning(p.questions)}</p>}
            <div className="saved-paper-actions">
              <Button className="saved-paper-open" theme="solid" icon={<IconBookStroked aria-hidden="true" />} onClick={() => openPaper(p, true)}>
                直接打开
              </Button>
              <Button onClick={() => exportPaper(p, "docx")}>Word</Button>
              <Button onClick={() => exportPaper(p, "pdf")}>PDF</Button>
              <Button onClick={() => exportPaper(p, "md")}>Markdown</Button>
            </div>
          </Card>
        ))}
      </div>
      </Modal>}
    </>
  );
}
async function exportPaper(p, format) {
  p = { ...p, ...exportFonts(store.get().settings) };
  const warning = C.reviewWarning(p.questions);
  const reminder = warning ? `；请留意：${warning}` : "";
  if (!native()) return notify("文件导出请在 Android 安装包中使用" + reminder);
  notify("正在准备讲义…" + reminder);
  const diagramWarning = selectedExportContent(p.exportContent).includes("questions")
    ? exportDiagramWarning(p.questions) : "";
  if (diagramWarning) Toast.warning({ id: "export-diagram-warning", content: diagramWarning, duration: 8 });
  try {
    if (format === "docx") native().exportDocx(JSON.stringify(await prepareDocx(p)));
    else if (format === "md") native().exportMarkdown(paperMarkdown(p));
    else if (format === "pdf") native().printPdf(paperHTML(p));
  } catch(e) { Toast.error(e.message); }
}
function PaperReader({ paper, fromSaved, close }) {
  const [fontSize, setFontSize] = useState(() => Math.max(16, Math.min(24, Number(store.get().settings.font) || 16)));
  const legacy = !Array.isArray(paper.exportContent);
  const selected = selectedExportContent(paper.exportContent);
  const showQuestion = legacy || selected.includes("questions");
  const showAnswer = legacy || selected.includes("answers");
  const showAnalysis = legacy || selected.includes("analysis");
  return (
    <div className="paper-reader" style={{ "--reading-size": `${fontSize}px` }}>
      <div className="paper-reader-toolbar">
        <Button onClick={close}>{fromSaved ? "返回已保存讲义" : "返回组卷"}</Button>
        <div className="paper-reader-font" role="group" aria-label="讲义字号">
          <Button aria-label="缩小讲义字号" disabled={fontSize <= 14} onClick={() => setFontSize(size => Math.max(14, size - 2))}>A−</Button>
          <span aria-live="polite">{fontSize}</span>
          <Button aria-label="放大讲义字号" disabled={fontSize >= 24} onClick={() => setFontSize(size => Math.min(24, size + 2))}>A+</Button>
        </div>
      </div>
      <article className="paper-reader-document" aria-label="讲义正文">
        <header className="paper-reader-heading">
          <h1>{paper.title}</h1>
          <Note>{paper.questions.length} 道 · {fromSaved ? "已保存讲义" : "当前组卷"}</Note>
        </header>
        {!paper.questions.length && <Note>这份讲义暂无题目。</Note>}
        {paper.questions.map((q, i) => {
          const hasImages = originalImagePaths(q).length > 0;
          return <section key={i} className="paper-reader-question" aria-label={`第 ${i + 1} 题`}
            data-copy-question={showQuestion ? questionCopyText(q) : undefined}>
            <h2>第 {i + 1} 题 {stamp(q)}</h2>
            {showQuestion && <QuestionContent q={q} showText={!hasImages || q.showTranscription} showImages={hasImages} />}
            {showAnswer && <section className="paper-reader-solution" aria-label="答案">
              <h3>答案</h3>
              <MathText text={q.answer || (q.answerImages?.length ? "" : q.answerAvailability === "not-provided" ? (q.answerAvailabilityNote || "原卷未附参考答案") : "待补充")} />
              <SolutionImages paths={q.answerImages} label="原卷答案" />
            </section>}
            {showAnalysis && <section className="paper-reader-solution" aria-label="解析">
              <h3>解析</h3>
              <MathText text={q.analysis || (!q.analysisImages?.length && !q.confirmedAnalysis ? "待补充" : "")} />
              <SolutionImages paths={q.analysisImages} label="原卷解析" />
              {q.confirmedAnalysis && <><h3>核验解析</h3><MathText text={q.confirmedAnalysis} /></>}
            </section>}
          </section>;
        })}
      </article>
    </div>
  );
}
function renderHandoutQuestion(q) {
  const hasImages = originalImagePaths(q).length > 0;
  return <QuestionContent q={q} showText={!hasImages || q.showTranscription} showImages={hasImages} />;
}
function Stats({ detail, browse, mode, setMode, learningGroup, onRecord, onEdit }) {
  const s = useData(), [filter, setFilter] = useState({});
  const qs = C.filter(s.questions, filter);
  return (
    <>
      <div className="entry-modes statistics-mode" role="group" aria-label="统计类别">
        <button type="button" aria-pressed={mode === "exam"} onClick={() => setMode("exam")}>考情统计</button>
        <button type="button" aria-pressed={mode === "learning"} onClick={() => setMode("learning")}>学情统计</button>
      </div>
      {mode === "learning" ? <LearningStats key={JSON.stringify(learningGroup)} initialGroup={learningGroup} onEdit={onEdit} onRecord={onRecord} renderQuestion={renderHandoutQuestion} /> : <Statistics questions={qs} taxonomy={taxonomy} onOpenQuestion={detail}
        renderFilters={summary => <QuestionFilters filter={filter} setFilter={setFilter} showSearch={false} showResultCount={false} toolbarContent={summary} />}
        onBrowse={(tag, method) => browse(method
          ? { query: `${tag} ${method}`, includeSpecialNumbers: true }
          : { ...filter, tag })} />}
    </>
  );
}
const sourceReviewLabels = { passed: "已通过", pending: "未核验", issue: "存疑", error: "有错误" };
function SourceReviewProgress({ progress, onSelect, selected }) {
  if (!progress.total) return null;
  return <div className="source-review-progress" aria-label="已录入题目校对进度">
    {Object.entries(sourceReviewLabels).map(([status, label]) => onSelect
      ? <button key={status} type="button" className={`source-review-link ${status === "error" && progress.error ? "source-review-error" : ""}`}
          aria-label={`查看${label}题目（${progress[status]}）`} aria-pressed={selected === status}
          onClick={() => onSelect(status)}>{label} {progress[status]}</button>
      : <span key={status} className={status === "error" && progress.error ? "source-review-error" : ""}>{label} {progress[status]}</span>)}
  </div>;
}
function SourceQuestionList({ source, status = "", onStatus, detail }) {
  const s = useData(), [limit, setLimit] = useState(20);
  const questions = sourceQuestions(source, s.questions);
  const filtered = questions.filter(q => !status || questionReviewStatus(q) === status);
  const select = next => { setLimit(20); onStatus(next); };
  return <div className="source-question-list">
    <h3>{source.displayName || source.name}</h3>
    <Note>点击核验状态筛选题目，查看详情可阅读原题、答案和核验说明。</Note>
    <Button aria-pressed={!status} onClick={() => select("")}>全部题目（{questions.length}）</Button>
    <SourceReviewProgress progress={sourceProgress(source, s.questions)} onSelect={select} selected={status} />
    <p role="status">{status ? sourceReviewLabels[status] : "全部"} · {filtered.length} 题</p>
    {filtered.slice(0, limit).map(q => <div className="source-question-row" key={`${q.id}:${q.number}`} data-question-id={q.id}>
      <div className="source-question-summary">
        <strong>{q.number != null && q.number !== "" ? `第 ${q.number} 题 · ` : ""}{q.title || "未命名题目"}</strong>
        <p className={`source-question-status source-question-status--${questionReviewStatus(q)}`}>{sourceReviewLabels[questionReviewStatus(q)]}</p>
        {["error", "issue"].includes(questionReviewStatus(q)) && q.review?.issue && <MathText className="source-question-reason" text={q.review.issue} />}
      </div>
      <Button onClick={() => detail(q.id, { source, number: q.number })}>查看详情</Button>
    </div>)}
    {!filtered.length && <Blank text={status ? `这份资料暂无${sourceReviewLabels[status]}的题目` : "这份资料暂无已入库题目"} />}
    {filtered.length > limit && <Button onClick={() => setLimit(n => n + 20)}>加载更多题目（剩余 {filtered.length - limit}）</Button>}
  </div>;
}
function SourceEditor({ source, editQuestion, close }) {
  const s = useData();
  const [name, setName] = useState(source.displayName || source.name);
  const [folder, setFolder] = useState(source.folder || "");
  const [year, setYear] = useState(source.year || "");
  const [region, setRegion] = useState(source.region || "");
  const questions = sourceQuestions(source, s.questions);
  const save = () => {
    if (!name.trim()) return Toast.error("请填写资料名称");
    if (store.change(state => {
      state.sourceMetadata = { ...state.sourceMetadata, [source.id]: { ...state.sourceMetadata?.[source.id], name: name.trim(), folder: folder.trim(), year: year.trim(), region: region.trim() } };
    })) { notify("资料信息已保存"); close(); }
  };
  return <div className="source-editor">
    <Field label="资料名称"><Input id="source-name" value={name} onChange={setName} /></Field>
    <Field label="资料分类"><Input id="source-folder" value={folder} onChange={setFolder} /></Field>
    <div className="form-grid">
      <Field label="年份"><Input id="source-year" value={year} onChange={setYear} placeholder="未标注" /></Field>
      <Field label="区县"><Input id="source-region" value={region} onChange={setRegion} placeholder="未标注" /></Field>
    </div>
    <Note>年份和区县按原文件名识别，可在此修正；留空则归入未标注。修改资料信息不会重命名原文件。</Note>
    <Button theme="solid" onClick={save}>保存资料信息</Button>
    <h3>已入库题目（{questions.length}）</h3>
    <SourceReviewProgress progress={sourceProgress(source, s.questions)} />
    {questions.length ? questions.map(q => <div className="source-question-row" key={`${q.id}:${q.number}`}>
      <span>{q.number ? `第 ${q.number} 题 · ` : ""}{q.title || "未命名题目"} · {sourceReviewLabels[questionReviewStatus(q)]}</span>
      <Button onClick={() => editQuestion(s.questions.find(item => item.id === q.id))}>编辑题目</Button>
    </div>) : <Note>这份资料尚无已入库题目。新增题目请到录入页添加。</Note>}
  </div>;
}
function Sources({ open, onImport }) {
  const s = useData(),
    [query, setQuery] = useState(""),
    [page, setPage] = useState(1);
  const all = [...store.sources(), ...s.sources].map(x => ({ ...sourcePresentation(x, s.sourceMetadata?.[x.id]), progress: sourceProgress(x, s.questions) })).filter(x => x.progress.total > 0),
    list = all.filter(sourceMatcher(query, all));
  const currentPage = Math.min(page, Math.max(1, Math.ceil(list.length / 20)));
  const changeQuery = value => { setQuery(value || ""); setPage(1); };
  const clear = () => changeQuery("");
  const hasQuery = !!query.trim();
  return (
    <>
      <div className="sources-toolbar">
        <Button onClick={() => open({ type: "recycle", title: "回收站" })}>
          回收站 ({s.questions.filter((q) => q.deleted).length})
        </Button>
        <Button onClick={() => open({ type: "tags", title: "标签管理" })}>
          标签管理
        </Button>
        <Button onClick={() => open({ type: "audit", title: "操作记录" })}>
          操作记录
        </Button>
        <Button className="sources-import" theme="solid" icon={<IconPlus />} onClick={onImport}>
          导入题目
        </Button>
      </div>
      <div className="source-search">
        <Input
          id="source-query"
          size="large"
          prefix={<IconSearch />}
          showClear
          placeholder="搜索资料 / 标签（空格分隔）"
          aria-label="搜索资料或标签，多个关键词用空格分隔，支持拼音"
          value={query}
          onChange={changeQuery}
        />
        <div className="source-search-result">
          <span role="status">匹配 {list.length} 份 / 全部 {all.length} 份资料</span>
          {hasQuery && <Button theme="borderless" onClick={clear}>清除搜索</Button>}
        </div>
      </div>
      <div className="question-grid">
        {list.slice((currentPage - 1) * 20, currentPage * 20).map((x) => (
          <Card key={x.id} className="source-card">
            <Space wrap>
              <Tag color="blue">{x.format || "文件"}</Tag>
              {x.hasAnswers === false && <Tag color="grey">{x.answerAvailability?.displayText || "原卷未附答案"}</Tag>}
              <Tag color={x.progress.total ? "blue" : "grey"}>
                {x.progress.total ? `已录入 ${x.progress.total} 题` : "尚未录题"}
              </Tag>
            </Space>
            <h3>{x.displayName}</h3>
            <p className="source-original-name">原文件：{x.originalName}</p>
            <SourceReviewProgress progress={x.progress} onSelect={status => open({type: "source-questions", title: "资料题目", source: x, status})} />
            <div className="source-card-footer">
            <Note>{x.folder}</Note>
            <Space className="source-card-actions">
              <Button onClick={() => open({type: "source-questions", title: "资料题目", source: x, status: ""})}>查看题目</Button>
              <Button
                theme="solid"
                onClick={() => nativeAction("openSource", x.path, x.originalName.replace(/\.(pdf|docx?)$/i, ext => ext.toLowerCase()))}
              >
                打开原件
              </Button>
              <Button onClick={() => open({type: "source-editor", title: "编辑资料", source: x})}>
                编辑
              </Button>
            </Space>
            </div>
              {s.sources.some((y) => y.id === x.id) && (
                <Button
                  className="source-remove"
                  type="danger"
                  onClick={async () => {
                    if (
                      await confirm(
                        "移除资料？",
                        "已有题目和讲义中的引用文件会保留。",
                      )
                    )
                      store.change(
                        (s) =>
                          (s.sources = s.sources.filter((y) => y.id !== x.id)),
                      );
                  }}
                >
                  移除资料
                </Button>
              )}
          </Card>
        ))}
      </div>
      {!list.length && <Empty title={all.length ? "没有匹配的资料" : "尚无已录题资料"} description={all.length ? "减少关键词，或清除搜索查看全部资料。" : "在录入页导入题目后，对应的原始资料会显示在这里。"}>
        {hasQuery && <Button onClick={clear}>清除搜索条件</Button>}
      </Empty>}
      {list.length > 20 && <Pagination
        total={list.length}
        pageSize={20}
        currentPage={currentPage}
        showSizeChanger={false}
        onPageChange={setPage}
      />}
    </>
  );
}
function FontSizeField({ field, value, onCommit }) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);
  const commit = () => {
    if (!draft.trim() || !Number.isFinite(Number(draft))) { setDraft(String(value)); return; }
    const next = normalizeFont(draft, field);
    onCommit(next);
    // Read the saved value so a failed save also restores the input.
    setDraft(String(store.get().settings[field.key]));
  };
  return <Field label={field.label} className="settings-number-field settings-font-field">
    <Input aria-label={`${field.label}字号`} inputMode="numeric" suffix={field.unit}
      value={draft} onChange={setDraft} onBlur={commit}
      onKeyDown={event => { if (event.key === "Enter") event.currentTarget.blur(); }} />
  </Field>;
}
function Settings({ dirtyRef, replayTutorial }) {
  const s = useData(),
    [form, setForm] = useState({ ...s.settings }),
    [key, setKey] = useState(""),
    [includeBackupKey, setIncludeBackupKey] = useState(false),
    [usageLimit, setUsageLimit] = useState(10),
    [models, setModels] = useState([]),
    [pending, setPending] = useState(""),
    [feedback, setFeedback] = useState("");
  const mounted = useRef(true);
  useEffect(() => () => { mounted.current = false; dirtyRef.current = false; }, [dirtyRef]);
  dirtyRef.current = form.endpoint !== s.settings.endpoint ||
    form.model !== s.settings.model || key !== "";
  const set = (k, v) => {
    if ([...fontFields.map(f => f.key), "compact", "spacing", "defaultPaperTitle", "answerExpanded", "bankAnswerExpanded", "builderAnswerExpanded", "hideSpecialNumbers"].includes(k)) {
      const value = k === "spacing" ? Math.max(0, Math.min(10, Math.floor(Number(v) || 0))) : v;
      store.change(s => { s.settings[k] = value; });
      return;
    }
    if (["endpoint", "model"].includes(k)) {
      setFeedback("");
      if (k === "endpoint") setModels([]);
      setForm(f => ({ ...f, [k]: v, vision: false, visionStatus: "unknown", probeMessage: "" }));
    } else setForm(f => ({ ...f, [k]: v }));
  };
  async function configure(action) {
    if (pending) return;
    if (getJob()) return notify("请等待当前 AI 请求完成后再配置接口");
    if (!native()) return notify("请在 Android 安装包中使用此功能");
    if (!form.endpoint.trim()) return Toast.error("请填写 Base URL");
    if (action === "test" && !form.model.trim()) return Toast.error("请选择或填写模型名称");
    if (!save()) return;
    if (native().hasKey() !== "yes") return Toast.error("请填写 API Key");
    setPending(action); setFeedback(action === "models" ? "正在获取模型列表…" : "正在测试文本连接…");
    try {
      if (action === "models") {
        const list = await fetchModels(form.endpoint);
        if (!mounted.current) return;
        setModels(list);
        setFeedback(list.length ? `已获取 ${list.length} 个模型，请选择后测试连接` : "服务返回空模型列表，可手动填写模型 ID");
      } else {
        const config = { ...store.get().settings };
        if (!store.change(s => { s.settings.vision = false; s.settings.visionStatus = "unknown"; })) throw Error("无法保存探测状态");
        setForm(f => ({ ...f, vision: false, visionStatus: "unknown" }));
        const result = await probeModel(config.endpoint, config.model, () => {
          if (mounted.current) setFeedback("文本连接成功，正在探测识图能力…");
        });
        // Ignore results when a different configuration was saved while this panel was closed.
        const current = store.get().settings;
        if (current.apiRevision !== config.apiRevision) return;
        if (!store.change(s => Object.assign(s.settings, result))) throw Error("探测结果保存失败");
        if (mounted.current) { setForm(f => ({ ...f, ...result })); setFeedback(result.probeMessage); }
      }
    } catch (e) { if (mounted.current) setFeedback(e.message); }
    finally { if (mounted.current) setPending(""); }
  }
  function save() {
    try {
      let endpoint = form.endpoint.trim();
      if (endpoint) apiURLs(endpoint);
      if (key && native()) {
        const r = native().setKey(key.trim());
        if (r !== "ok") throw Error(r);
      }
      const settings = {
        ...store.get().settings,
        vision: form.vision,
        visionStatus: form.visionStatus,
        probeMessage: form.probeMessage,
        apiRevision: (store.get().settings.apiRevision || 0) +
          ((key.trim() || endpoint !== store.get().settings.endpoint || form.model.trim() !== store.get().settings.model) ? 1 : 0),
        endpoint,
        model: form.model.trim(),
      };
      if (!store.change((s) => (s.settings = settings))) return false;
      setForm(f => ({ ...f, ...settings }));
      setKey("");
      dirtyRef.current = false;
      return true;
    } catch (e) {
      Toast.error(e.message);
      return false;
    }
  }
  return (
    <div className="settings-layout">
      <div className="settings-tutorial">
        <b>API 配置教程</b>
        <Button theme="light" type="primary" onClick={replayTutorial}>重播教程</Button>
      </div>
      <Tabs type="line">
      <TabPane tab="AI 接口" itemKey="ai">
        <ApiFields
          ids={{ endpoint: "endpoint", key: "apiKey", model: "model" }}
          endpoint={form.endpoint}
          apiKey={key}
          model={form.model}
          models={models}
          pending={pending}
          feedback={feedback}
          visionStatus={form.visionStatus}
          keyPlaceholder={native()?.hasKey() === "yes" ? "已保存，留空保持不变" : "尚未配置"}
          onEndpoint={v => set("endpoint", v)}
          onKey={v => { setKey(v); setModels([]); set("model", form.model); }}
          onModel={v => set("model", v)}
          onFetchModels={() => configure("models")}
          onTest={() => configure("test")}
          onClear={async () => {
            if (
              native() &&
              (await confirm(
                "清除 API Key？",
                "下次调用 AI 前需要重新填写。",
              ))
            ) {
              let r = native().setKey("");
              if (r === "ok") {
                setKey("");
                set("model", form.model);
                store.change(s => { s.settings.vision = false; s.settings.visionStatus = "unknown"; s.settings.apiRevision = (s.settings.apiRevision || 0) + 1; });
                notify("已清除");
              } else Toast.error(r);
            }
          }}
        />
        <h3>AI 使用记录</h3>
        <Note>累计 {s.usage.length} 次调用，含导入识别、命名、自动标注及重试。已返回表示收到服务回复，不代表内容已通过校验；未提供用量时显示未知。</Note>
        {s.usage
          .slice(-usageLimit)
          .reverse()
          .map((u, i) => (
            <p className="muted" key={i}>
              {new Date(u.at).toLocaleString()} · {u.mode || "题目 AI"}
              {u.phase ? ` · ${u.phase}` : ""}
              {u.page ? ` · 第 ${u.page} ${['doc', 'docx'].includes(u.format) ? '段' : '页'}` : ""}
              {u.batch ? ` · 第 ${u.batch} 批` : ""}
              {u.attempt > 1 ? ` · 第 ${u.attempt} 次尝试` : ""}
              {" · "}{({ completed: "已返回", error: "失败", cancelled: "已取消" })[u.status] || "已返回"}
              {" · "}{u.model} ·{" "}
              {u.tokens ?? "未知"} tokens
            </p>
          ))}
        {s.usage.length > usageLimit && <Button onClick={() => setUsageLimit(n => n + 20)}>查看更多使用记录</Button>}
      </TabPane>
      <TabPane tab="阅读与导出" itemKey="display">
        <Note>修改立即生效并自动保存。</Note>
        <section className="settings-preview-modes" aria-labelledby="settings-preview-modes-title">
          <h3 id="settings-preview-modes-title">预览方式</h3>
          {[["bank", "题库页面"], ["builder", "组卷页面"]].map(([page, label]) => <div key={page}>
            <Field label={`${label}默认预览模式`}>
              <Select aria-label={`${label}默认预览模式`}
                value={page === 'bank' ? s.settings.bankPreviewMode : s.settings.builderShowImages ? 'image' : 'text'}
                optionList={[{value: 'text', label: '文字'}, {value: 'image', label: '原图'}]}
                onChange={value => store.change(state => {
                  if (page === 'bank') state.settings.bankPreviewMode = value;
                  else { state.settings.builderShowImages = value === 'image'; state.settings.builderShowPreview = false; }
                })} />
            </Field>
            <Field label={`${label}没有原图时`}>
              <Select aria-label={`${label}没有原图时`} value={s.settings[`${page}MissingImage`]}
                optionList={[{value: 'text', label: '使用文字'}, {value: 'hide', label: '不显示预览'}]}
                onChange={value => store.change(state => { state.settings[`${page}MissingImage`] = value; })} />
            </Field>
          </div>)}
          <Note>“没有原图时”仅在使用原图预览时生效；不显示预览仍保留题目标题、标签和操作。组卷页也可通过底部开关调整显示。</Note>
        </section>
        <div className="setting-row">
          <span>默认屏蔽第 10、15、21 题</span>
          <Switch checked={s.settings.hideSpecialNumbers} onChange={v => set("hideSpecialNumbers", v)} aria-label="默认屏蔽第 10、15、21 题" />
        </div>
        <Note>按原始题号隐藏题库和随机抽题中的这些题目。关闭后显示红色标记；已选入的题目和已保存讲义保留。</Note>
        <section className="settings-fonts" aria-labelledby="settings-fonts-title">
          <h3 id="settings-fonts-title">字号</h3>
          {fontFields.map(field => <FontSizeField key={field.key} field={field}
            value={s.settings[field.key]} onCommit={value => set(field.key, value)} />)}
          <Note>页面字号为 6–36 px，导出字号为 8–72 pt，输入后离开输入框即可保存；答案字号同时用于解析。原图中的文字保持原样，Markdown 字号由阅读软件决定。</Note>
          <section className="settings-reading-preview" aria-label="字号效果预览">
            <Note>字号效果预览</Note>
            <QuestionText text={"已知函数 $f(x)=x^2-2x+1$，求函数的最小值。"} />
          </section>
        </section>
        <div className="setting-row">
          <span>紧凑卡片</span>
          <Switch
            checked={s.settings.compact}
            onChange={(v) => set("compact", v)}
            aria-label="紧凑卡片"
          />
        </div>
        <Note>缩小题库和组卷卡片的内边距与卡片间距，保留原有字号和图片大小。</Note>
        <section className="settings-answer-pages" aria-labelledby="settings-answer-pages-title">
          <h3 id="settings-answer-pages-title">答案解析</h3>
          <Note>题库和组卷开启后直接显示答案解析，关闭后仅显示题目；题目详情控制默认展开。</Note>
          {[["bankAnswerExpanded", "题库页面"], ["answerExpanded", "题目详情页面"], ["builderAnswerExpanded", "组卷页面"]].map(([key, label]) =>
            <div className="setting-row" key={key}>
              <span>{label}</span>
              <Switch checked={key === "answerExpanded" ? s.settings[key] !== false : s.settings[key] === true}
                onChange={value => set(key, value)} aria-label={label} />
            </div>
          )}
        </section>
        <Note>进入组卷页时自动填入当天日期，可在讲义名称框修改；导出文件内标题与讲义名称一致。</Note>
        <Field label="默认留白行数" className="settings-number-field">
          <InputNumber
            aria-label="默认留白行数"
            min={0}
            max={10}
            precision={0}
            value={s.settings.spacing}
            onChange={(v) => set("spacing", v)}
          />
        </Field>
        <Note>用于 Word / PDF 题目后的答题空白，0 行表示不留白。修改后同步当前组卷，也可在「讲义设置」中单独调整；屏幕题目预览不显示留白。</Note>
      </TabPane>
      <TabPane tab="数据与备份" itemKey="data">
        <Banner
          type="info"
          description="备份包含题目、暂存区、历史、讲义、讲义错题标注、学生档案、设置和导入附件，默认不包含 API Key。卸载前请先备份。"
        />
        <div className="settings-backup-row">
          <label className="batch-checkbox">
            <input type="checkbox" checked={includeBackupKey} onChange={e => setIncludeBackupKey(e.target.checked)} />
            <span>包含 API Key（明文）</span>
          </label>
          <Space className="settings-backup-actions">
            <Button onClick={() => {
              nativeAction("backup", includeBackupKey);
              setIncludeBackupKey(false);
            }}>导出备份 ZIP</Button>
            <Button onClick={() => nativeAction("pick", "backup")}>
              恢复备份
            </Button>
          </Space>
        </div>
        {includeBackupKey && <Note>ZIP 将包含明文 API Key，请妥善保管，勿分享给他人。</Note>}
        <h3>MathDesk · {appVersion}</h3>
      </TabPane>
      </Tabs>
    </div>
  );
}
function Recycle() {
  const s = useData(), [selected, setSelected] = useState(new Set());
  const questions = s.questions.filter(q => q.deleted);
  const selectedIds = questions.filter(q => selected.has(q.id)).map(q => q.id);
  const [deleting, setDeleting] = useState(false);
  const permanentlyDelete = async ids => {
    if (deleting) return;
    setDeleting(true);
    try {
      if (!(await confirm(`永久删除 ${ids.length} 道题？`, "题目及其编辑历史、AI 记录将永久删除，无法恢复。已保存讲义不受影响。"))) return;
      const count = permanentlyDeleteQuestions(ids);
      if (count === null) return;
      setSelected(previous => new Set([...previous].filter(id => !ids.includes(id))));
      notify(`已永久删除 ${count} 道题`);
    } finally {
      setDeleting(false);
    }
  };
  const restore = ids => {
    const count = restoreQuestions(ids);
    if (count === null) return;
    setSelected(previous => new Set([...previous].filter(id => !ids.includes(id))));
    notify(`已恢复 ${count} 道题`);
  };
  return (
    <>
      {!!questions.length && <div className="recycle-toolbar">
        <BatchCheckbox checked={selectedIds.length === questions.length}
          indeterminate={selectedIds.length > 0 && selectedIds.length < questions.length}
          onChange={e => setSelected(new Set(e.target.checked ? questions.map(q => q.id) : []))}>
          全选回收站 ({questions.length})
        </BatchCheckbox>
        <div className="recycle-bulk-actions">
          <Button theme="solid" disabled={deleting || !selectedIds.length} onClick={() => restore(selectedIds)}>
            恢复所选 ({selectedIds.length})
          </Button>
          <Button type="danger" disabled={deleting || !selectedIds.length} onClick={() => permanentlyDelete(selectedIds)}>
            永久删除所选 ({selectedIds.length})
          </Button>
        </div>
      </div>}
      {questions
        .map((q) => (
          <Card key={q.id} className="section-card recycle-card" data-copy-question={questionCopyText(q)}>
            <h3>{q.title || "未命名题目"}</h3>
            <QuestionContent q={q} />
            <div className="recycle-card-actions">
              <BatchCheckbox checked={selected.has(q.id)} aria-label={`选择恢复：${q.title || "未命名题目"}`}
                onChange={e => setSelected(previous => {
                  const next = new Set(previous);
                  e.target.checked ? next.add(q.id) : next.delete(q.id);
                  return next;
                })}>选择此题</BatchCheckbox>
              <Space wrap>
                <Button disabled={deleting} onClick={() => restore([q.id])}>恢复题目</Button>
                <Button type="danger" disabled={deleting} onClick={() => permanentlyDelete([q.id])}>永久删除</Button>
              </Space>
            </div>
          </Card>
        ))}
      {!questions.length && <Empty title="回收站是空的" />}
    </>
  );
}
function Audit() {
  const s = useData();
  return (
    <>
      {s.logs.slice(0, 100).map((l, i) => (
        <div className="audit-row" key={i}>
          <b>{l.action}</b>
          <p>{l.title}</p>
          <Note>{new Date(l.at).toLocaleString()}</Note>
        </div>
      ))}
      {!s.logs.length && <Empty title="暂无记录" />}
    </>
  );
}
function TagManager() {
  const s = useData(),
    [old, setOld] = useState(""),
    [next, setNext] = useState("");
  return (
    <>
      <Note>
        合并或重命名知识点；原标签写入备注作为搜索别名，受影响题目重新标记为未核验，学生档案中的同名常错标签同步更新。
      </Note>
      <Field label="原标签">
        <Select
          filter
          value={old || undefined}
          optionList={options([...new Set(s.questions.flatMap((q) => q.tags))])}
          onChange={setOld}
        />
      </Field>
      <Field label="新标签">
        <Input value={next} onChange={setNext} />
      </Field>
      <Button
        theme="solid"
        onClick={async () => {
          let b = next.trim();
          if (!old || !b || old === b) return notify("请填写两个不同标签");
          const count = s.questions.filter((q) => q.tags.includes(old)).length;
          if (
            !(await confirm(
              "合并 / 重命名",
              `将修改 ${count} 道题，并重新标记为未核验。已保存讲义保持原内容。`,
            ))
          )
            return;
          store.change((s) => {
            s.questions
              .filter((q) => q.tags.includes(old))
              .forEach((q) => {
                q.history ??= [];
                q.history.push(historyEntry(q));
                q.tags = [...new Set(q.tags.map((t) => (t === old ? b : t)))];
                q.note = (q.note || "") + "\n标签别名：" + old;
                q.verified = false;
                delete q.review;
                q.version++;
              });
            renameStudentTag(s, old, b);
            log(s, "标签合并");
          });
          setOld("");
          setNext("");
        }}
      >
        合并 / 重命名
      </Button>
    </>
  );
}
function History({ id, detail }) {
  const s = useData(),
    q = s.questions.find((q) => q.id === id);
  return (
    <>
      <Note>当前 v{q.version}，恢复旧版本会创建新版本。</Note>
      {[...(q.history || [])].reverse().map((h, i) => (
        <Card key={i} className="section-card">
          <h3>
            v{h.version} · {h.value.title}
          </h3>
          <Note>{new Date(h.at).toLocaleString()}</Note>
          <MathText text={h.value.stem.slice(0, 150)}/>
          <Button
            onClick={async () => {
              if (await confirm("恢复此版本？", "当前版本也会记录到历史中。"))
                if (
                  store.change((s) => {
                    let old = s.questions.find((q) => q.id === id),
                      v = C.snapshot(h.value);
                    v.history = [...old.history, historyEntry(old)];
                    v.version = old.version + 1;
                    v.ai = old.ai;
                    s.questions[s.questions.indexOf(old)] = v;
                    log(s, "恢复题目版本", v);
                  })
                )
                  detail(id);
            }}
          >
            恢复此版本
          </Button>
        </Card>
      ))}
      {!q.history?.length && <Empty title="尚无修改记录" />}
    </>
  );
}
function Review({ id, index, detail, edit }) {
  const s = useData(),
    q = s.questions.find((q) => q.id === id),
    r = q.ai[index];
  let parsed;
  try {
    parsed = normalizeAIResult(C.aiParse(r.content));
  } catch (_) {}
  const [form, setForm] = useState(() => ({
      answer: parsed?.answer || "",
      solution: parsed?.solution || "",
      tags: (parsed?.knowledge || []).map((x) => x.tag).join("，"),
      methods: normalizeMethods((parsed?.methods || []).map((x) => x.tag)).methods.join("，"),
      evidence: (parsed?.knowledge || [])
        .map((x) => x.tag + "：" + x.reason)
        .join("\n"),
    })),
    [checked, setChecked] = useState(false),
    [reviewStatus, setReviewStatus] = useState("pending");
  if (!parsed)
    return (
      <>
        <Banner
          type="warning"
          description="返回格式未匹配结构，请复制需要的内容到题目编辑页。"
        />
        <TextArea value={r.content} readOnly rows={12} />
        <Button onClick={() => edit(q)}>编辑题目</Button>
      </>
    );
  return (
    <>
      <Banner
        type={r.version === q.version ? "info" : "warning"}
        description={
          r.version === q.version
            ? "请核对每个步骤、答案与标签依据。"
            : "题目已修改，此候选基于旧版本，请重新请求 AI。"
        }
      />
      {[
        ["answer", "简明答案"],
        ["solution", "核验解析"],
        ["tags", "知识点（逗号分隔）"],
        ["methods", "解法（标准目录）"],
        ["evidence", "标签依据"],
      ].map(([k, label]) => (
        <Field key={k} label={label}>
          {k === "methods" ? <Select multiple filter aria-label="候选解法标签"
            value={C.tags(form.methods)} optionList={options(methodNames)}
            onChange={(v) => setForm((f) => ({ ...f, methods: v.join("，") }))} /> : <TextArea
            value={form[k]}
            onChange={(v) => setForm((f) => ({ ...f, [k]: v }))}
            autosize={{ minRows: 2, maxRows: 10 }}
          />}
          {["answer","solution"].includes(k) && <MathPreview text={form[k]}/>}
        </Field>
      ))}
      <Field label="核验结果">
        <Select value={reviewStatus} onChange={setReviewStatus} optionList={[
          {value: "passed", label: "已通过"},
          {value: "pending", label: "未核验"},
          {value: "issue", label: "存疑"},
          {value: "error", label: "有错误"},
        ]} />
      </Field>
      {parsed.uncertainty && <Note>不确定项：{parsed.uncertainty}</Note>}
      <Checkbox
        checked={checked}
        onChange={(e) => setChecked(e.target.checked)}
      >
        我已检查题干、推导、答案与分类
      </Checkbox>
      <div className="sticky-actions">
        <Button
          theme="solid"
          block
          disabled={r.version !== q.version || !checked}
          onClick={() => {
            if ([form.answer,form.solution].some(x=>renderMath(x).errors.length)) return notify("请先修正公式语法");
            if (!C.tags(form.tags).length) return notify("至少填写一个知识点");
            const current = store.get().questions.find((q) => q.id === id);
            if (current.version !== r.version)
              return notify("题目版本已变化，请重新审核");
            if (
              store.change((s) => {
                let q = s.questions.find((q) => q.id === id);
                q.history ??= [];
                q.history.push(historyEntry(q));
                Object.assign(q, {
                  answer: form.answer,
                  confirmedAnalysis: form.solution,
                  tags: C.tags(form.tags),
                  methods: C.tags(form.methods),
                  evidence: form.evidence,
                  verified: true,
                });
                q.review = {revision: q.review?.revision || 1, status: reviewStatus, reviewedAt: new Date().toISOString(), reviewer: "人工确认"};
                delete q.reviewUpdateAvailable;
                q.ai[index].accepted = true;
                q.version++;
                log(s, "确认 AI 候选", q);
              })
            )
              detail(id);
          }}
        >
          确认保存
        </Button>
      </div>
    </>
  );
}
class Boundary extends React.Component {
  state = { error: null };
  static getDerivedStateFromError(e) {
    return { error: e };
  }
  render() {
    if (this.state.error)
      return (
        <div className="boot">
          <Banner
            type="danger"
            title="界面加载失败"
            description="请保留应用数据，重新打开后再试。"
          />
          <pre>{this.state.error.message}</pre>
        </div>
      );
    return this.props.children;
  }
}
const root = createRoot(document.getElementById("root"));
// Keep the initial icon visible until the local library is ready.
store
  .boot()
  .then(() =>
    root.render(
      <Boundary>
        <LocaleProvider>
          <App />
        </LocaleProvider>
      </Boundary>,
    ),
  )
  .catch((e) =>
    root.render(
      <div className="boot">
        <Banner
          type="danger"
          title="题库加载失败"
          description={e.message + "。请勿卸载，以免丢失数据。"}
        />
      </div>,
    ),
  );
