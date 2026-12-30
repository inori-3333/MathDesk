import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Button, Card, Input } from "@douyinfe/semi-ui";
import { Select } from "./Select";
import { analyze, percentage, questionNumber, scopes, scoreChange, trendOf, trendLabels } from "./statisticsData";

const scoreText = value => value === null ? "待补分值" : `${Number(value.toFixed(1))} 分`;
const averageText = value => value === null ? "样本不足" : `${scoreText(value)}/套`;
const percent = (count, total) => `${percentage(count, total).toFixed(0)}%`;
const views = [["trends", "趋势"], ["positions", "题位"], ["profile", "知识点"]];
const emptyText = "当前范围暂无已分类题目，请调整筛选或统计口径。";

function TrendBadge({ trend, change, title = "最近一年较此前试卷平均分值的变化" }) {
  return trend ? <span className={`stats-trend trend-${trend}`} title={title}>{change === undefined || trend === 'flat' ? trendLabels[trend] : `${change > 0 ? '+' : '−'}${scoreText(Math.abs(change))}`}</span> : null;
}

function Topics({ data, openTopic }) {
  const [query, setQuery] = useState("");
  const matches = data.topics.filter(topic => topic.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  return <Card title="考点分值" className="stats-topics statistics-wide stats-search-card"
      headerExtraContent={data.topics.length > 6 ? <Input aria-label="搜索知识点" placeholder="搜索知识点" showClear value={query} onChange={setQuery} className="stats-header-search" /> : null}>
      <section className="stats-level">
        <ul className="stats-bars">{matches.map(topic => {
          const [value, total] = [topic.score, data.totalScore];
          return <li key={topic.name} className={`level-${topic.level}`}><button type="button" className="stats-bar stats-bar-action" onClick={() => openTopic(topic.name)}
            aria-label={`${topic.name}，${averageText(topic.averageScore)}，查看知识点`}>
            <span className="stats-bar-content">
              <span className="stats-bar-label">
                <span className="stats-bar-name">{topic.name} <TrendBadge trend={topic.trend} change={topic.scoreChange} /></span>
                <span className="stats-bar-value"><b>{averageText(topic.averageScore)}</b>{topic.averageScore !== null && <span>占 {percent(value, total)}</span>}</span>
              </span>
              <span className="stats-bar-track" aria-hidden="true"><span style={{ width: percent(value, total) }} /></span>
            </span>
            <span className="stats-row-chevron" aria-hidden="true">›</span>
          </button></li>;
        })}</ul>
      </section>
      {query.trim() && !matches.length && <p className="frequency-empty" role="status">没有匹配的知识点。</p>}
      {data.missing.length > 0 && <section className="stats-level level-missing">
        <h3>已分类题目中未出现<small>{data.missing.length} 个内置知识点</small></h3>
        <div className="stats-coverage-tags">{data.missing.map(name => <span key={name}>{name}</span>)}</div>
      </section>}
    </Card>;
}

function Positions({ data, openTopic }) {
  const cardsRef = useRef(null);
  useLayoutEffect(() => {
    const root = cardsRef.current;
    if (!root) return;
    const contents = [...root.querySelectorAll('.stats-position-content')];
    const resize = () => {
      const height = Math.ceil(Math.max(0, ...contents.map(el => el.getBoundingClientRect().height)));
      root.style.setProperty('--position-content-height', `${height}px`);
    };
    const observer = new ResizeObserver(resize);
    contents.forEach(el => observer.observe(el));
    resize();
    return () => observer.disconnect();
  }, [data.positions]);
  if (!data.positions.length) return <Card className="stats-positions"><p className="frequency-empty" role="status">当前已分类题目没有可统计的试卷题位，请补充题号或该题位的知识点分类。</p></Card>;
  const groups = ["选择题", "填空题", "大题", "其他题型"].map(name => ({
    name,
    positions: data.positions.filter(position => {
      const type = position.types[0]?.name;
      const group = type === "解答题" || type === "大题" ? "大题" :
        type === "选择题" || type === "填空题" ? type : "其他题型";
      return group === name;
    }),
  })).filter(group => group.positions.length);
  const rate = (position, tag) => `${Number(percentage(tag.count, position.papers).toFixed(1))}%`;
  return <Card title="题位" className="stats-positions">
    <div ref={cardsRef}>{groups.map(group => <section className="stats-position-group" key={group.name}>
      <h3>{group.name}</h3>
      <ol className="stats-position-list">{group.positions.map(position => <li key={position.number}><div className="stats-position-content">
        <div className="stats-position-head"><strong>第 {position.number} 题</strong></div>
        <div className="stats-position-tags">{position.tags.map(tag => <button key={tag.name} type="button" className="stats-chip" onClick={() => openTopic(tag.name)}
          aria-label={`第 ${position.number} 题：${tag.name}，该题位已分类的试卷中 ${rate(position, tag)} 考查`}>
          {tag.name}<b>{rate(position, tag)}</b>
        </button>)}</div>
      </div></li>)}</ol>
    </section>)}</div>
  </Card>;
}

function Trends({ data, openTopic, selectedYears, setSelectedYears }) {
  const [query, setQuery] = useState("");
  const years = selectedYears === null ? data.years.slice(-4) : data.years.filter(year => selectedYears.includes(year));
  const topics = data.topics.filter(topic => topic.papers).map(topic => ({ ...topic, series: topic.series.filter(point => years.includes(point.year)) }));
  const rows = topics.filter(topic => topic.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const maxScore = Math.max(1, ...topics.flatMap(item => item.series.map(point => point.averageScore || 0)));
  const trendTitle = "所选年份中，最近一年较此前所选年份试卷平均分值的变化";
  return <Card title="年度趋势" className="stats-trends statistics-wide">
    <div className="stats-year-picker">
      <div className="field">
        <div className="stats-year-heading">
          <span id="stats-years-label">查看年份</span>
          <div className="stats-year-actions">
            <Button size="small" theme="borderless" disabled={!data.years.length} onClick={() => setSelectedYears([...data.years])}>全选</Button>
            <Button size="small" theme="borderless" disabled={!data.years.length} onClick={() => setSelectedYears(data.years.slice(-4))}>最近四年</Button>
          </div>
        </div>
        <Select aria-labelledby="stats-years-label" multiple filter showClear maxTagCount={2} clickToHide={false}
          placeholder="请选择年份（可多选）" value={years} onChange={value => setSelectedYears(value || [])}
          optionList={data.years.map(year => ({ value: year, label: `${year} 年` }))} />
      </div>
    </div>
    {!years.length ? <p className="frequency-empty" role="status">{data.years.length ? "请选择要查看的年份。" : "当前样本没有带年份的试卷。"}</p> : <>
    {data.topics.length > 6 && <Input aria-label="搜索趋势知识点" placeholder="搜索知识点" showClear value={query} onChange={setQuery} className="stats-chart-search" />}
    <div className="stats-matrix-scroll" tabIndex={0} role="region" aria-label="知识点年度趋势表，可横向及纵向滚动">
      <table className="stats-matrix">
        <thead><tr><th scope="col">知识点</th>{years.map(year => <th key={year} scope="col">{year}<small>{data.scoredPaperYears[year] || 0} 套计分</small></th>)}{years.length > 1 && <th scope="col" title={trendTitle}>趋势</th>}</tr></thead>
        <tbody>{rows.map(topic => <tr key={topic.name}>
          <th scope="row"><button type="button" className="stats-link" onClick={() => openTopic(topic.name)}>{topic.name}</button></th>
          {topic.series.map(point => <td key={point.year} title={point.scoredPapers ? `${topic.name} · ${point.year}：${averageText(point.averageScore)}，合计 ${scoreText(point.score)} / ${point.scoredPapers} 套试卷` : `${point.year} 年暂无分类与分值齐全的试卷`}
            style={{ backgroundColor: `rgba(47,84,235,${point.averageScore ? 0.04 + point.averageScore / maxScore * 0.28 : 0})` }}>
            {point.averageScore === null ? "—" : scoreText(point.averageScore)}
          </td>)}
          {years.length > 1 && <td>{trendOf(topic.series) ? <TrendBadge trend={trendOf(topic.series)} change={scoreChange(topic.series)} title={trendTitle} /> : "样本不足"}</td>}
        </tr>)}</tbody>
      </table>
    </div>
    {query.trim() && !rows.length && <p className="frequency-empty" role="status">没有匹配的知识点。</p>}
    </>}
  </Card>;
}

function ProfileMethods({ topic, onBrowse }) {
  const [expanded, setExpanded] = useState(false);
  const methods = expanded ? topic.methods : topic.methods.slice(0, 8);
  const rate = count => `${Number(percentage(count, topic.count).toFixed(1))}%`;
  return <Card title="常用解法" className="stats-profile-methods">
    {methods.length ? <ul className="stats-bars">{methods.map(item => <li key={item.name}>
      <button type="button" className="stats-bar stats-bar-action" onClick={() => onBrowse?.(topic.name, item.name)}
        aria-label={`${item.name}，${item.count} 道，查看${topic.name}中使用此解法的题目`}>
        <span className="stats-bar-content">
          <span className="stats-bar-label"><span className="stats-bar-name">{item.name}</span>
            <span className="stats-bar-value"><b>{item.count} 道</b><span>{rate(item.count)}</span></span>
          </span>
          <span className="stats-bar-track" aria-hidden="true"><span style={{ width: rate(item.count) }} /></span>
        </span>
        <span className="stats-row-chevron" aria-hidden="true">›</span>
      </button>
    </li>)}</ul> : <p className="frequency-empty">这些题目尚未标注解法。</p>}
    {topic.methods.length > 8 && <Button theme="borderless" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
      {expanded ? "收起解法列表" : `查看全部 ${topic.methods.length} 种解法`}
    </Button>}
  </Card>;
}

function Profile({ data, topicName, setTopic, openTopic, onOpenQuestion, onBrowse }) {
  const topic = data.topics.find(item => item.name === topicName) || data.topics[0];
  if (!topic) return <Card className="stats-profile"><p className="frequency-empty" role="status">{emptyText}</p></Card>;
  const examples = [...topic.questions].sort((a, b) => String(b.year ?? "").localeCompare(String(a.year ?? ""), "zh-CN", { numeric: true }) || questionNumber(a) - questionNumber(b)).slice(0, 8);
  const facts = [
    ["每套平均", averageText(topic.averageScore)],
    ["题数", `${topic.count} 道`],
    ["分值占比", topic.averageScore === null ? "—" : percent(topic.score, data.totalScore)],
    ["近年变化", topic.scoreChange === null ? "样本不足" : `${topic.scoreChange > 0 ? "+" : ""}${scoreText(topic.scoreChange)}`],
  ];
  const list = (items, total, empty, clickable) => items.length ? <ul className="stats-bars">{items.map(item => <li key={item.name} className="stats-bar">
    <span className="stats-bar-label">
      <span className="stats-bar-name">{clickable ? <button type="button" className="stats-link" onClick={() => openTopic(item.name)}>{item.name}</button> : item.name}</span>
      <span className="stats-bar-value"><b>{item.count} 道</b><span>{percent(item.count, total)}</span></span>
    </span>
    <span className="stats-bar-track" aria-hidden="true"><span style={{ width: percent(item.count, total) }} /></span>
  </li>)}</ul> : <p className="frequency-empty">{empty}</p>;
  return <div className="statistics-grid">
    <Card className="stats-profile statistics-wide">
      <div className="field stats-profile-select"><span id="stats-topic-label">知识点</span>
        <Select aria-labelledby="stats-topic-label" filter value={topic.name} onChange={setTopic}
          optionList={data.topics.map(item => ({ value: item.name, label: `${item.name}（${item.count} 道）` }))} />
      </div>
      <dl className="stats-facts">{facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    </Card>
    <ProfileMethods key={topic.name} topic={topic} onBrowse={onBrowse} />
    <Card title="常综合考查" className="stats-profile-partners">
      {list(topic.partners, topic.count, "该知识点多为单独考查。", true)}
    </Card>
    <Card title="例题" className="stats-profile-examples statistics-wide">
      <ul className="stats-example-list">{examples.map(q => <li key={q.id}>
        <button type="button" className="stats-bar-action" onClick={() => onOpenQuestion?.(q.id)}>
          <span className="stats-bar-content">
            <span className="stats-example-title">{q.title || "未命名题目"}</span>
            <span className="stats-topic-meta">{[q.source, questionNumber(q) ? `第 ${questionNumber(q)} 题` : "", q.type].filter(Boolean).map(item => <span key={item}>{item}</span>)}</span>
          </span>
          <span className="stats-row-chevron" aria-hidden="true">›</span>
        </button>
      </li>)}</ul>
      {onBrowse && <Button theme="light" onClick={() => onBrowse(topic.name)}>在题库中查看全部 {topic.count} 道</Button>}
    </Card>
  </div>;
}

export function Statistics({ questions, taxonomy, onOpenQuestion, onBrowse, renderFilters }) {
  const [view, setView] = useState("trends");
  const [scope, setScope] = useState("all");
  const [topic, setTopic] = useState("");
  const [trendYears, setTrendYears] = useState(null);
  const data = useMemo(() => analyze(questions, taxonomy, scope), [questions, taxonomy, scope]);
  const openTopic = name => { setTopic(name); setView("profile"); window.scrollTo?.(0, 0); };
  const moveTab = (event, index) => {
    const next = event.key === "ArrowRight" ? (index + 1) % views.length
      : event.key === "ArrowLeft" ? (index + views.length - 1) % views.length
      : event.key === "Home" ? 0 : event.key === "End" ? views.length - 1 : -1;
    if (next < 0) return;
    event.preventDefault(); setView(views[next][0]);
    event.currentTarget.parentElement.children[next].focus();
  };
  const summary = <>
    <p role="status"><b>{data.total}</b> 道题</p>
    <div className="field stats-scope"><span id="stats-scope-label">统计口径</span>
      <Select aria-labelledby="stats-scope-label" value={scope} optionList={scopes} onChange={setScope} />
    </div>
  </>;
  return <section className="statistics" aria-label="考情统计">
    <div className="stats-sample">
      {renderFilters ? renderFilters(summary) : <div className="search-toolbar">{summary}</div>}
      {data.total > 0 && data.paperTotal > 0 && data.paperTotal < 3 && <small>试卷少于 3 套，规律仅供参考</small>}
    </div>
    <div className="stats-view-tabs" role="tablist" aria-label="统计视图">
      {views.map(([key, label], index) => <button key={key} id={`stats-tab-${key}`} type="button" role="tab"
        aria-selected={view === key} aria-controls={`stats-panel-${key}`} tabIndex={view === key ? 0 : -1}
        onClick={() => setView(key)} onKeyDown={event => moveTab(event, index)}>{label}</button>)}
    </div>
    {views.filter(([key]) => key !== view).map(([key]) => <div key={key} id={`stats-panel-${key}`} role="tabpanel" aria-labelledby={`stats-tab-${key}`} hidden />)}
    <div id={`stats-panel-${view}`} role="tabpanel" aria-labelledby={`stats-tab-${view}`}>
      {!data.total ? <Card><p className="frequency-empty" role="status">{scope === "all" ? "当前范围暂无题目，请调整筛选。" : emptyText}</p></Card> : !data.classifiedTotal ?
        <Card><p className="frequency-empty" role="status">当前范围有 {data.total} 道题，均未标注知识点，暂不能生成考点统计。</p></Card> : <>
        {view === "trends" && <div className="statistics-grid">
          <Topics data={data} openTopic={openTopic} />
          <Trends data={data} openTopic={openTopic} selectedYears={trendYears} setSelectedYears={setTrendYears} />
        </div>}
        {view === "positions" && <Positions data={data} openTopic={openTopic} />}
        {view === "profile" && <Profile data={data} topicName={topic} setTopic={setTopic} openTopic={openTopic} onOpenQuestion={onOpenQuestion} onBrowse={onBrowse} />}
      </>}
    </div>
  </section>;
}
