import React, { useEffect, useRef, useState } from "react";
import { Button, Card, Input } from "@douyinfe/semi-ui";
import { IconSearch } from "@douyinfe/semi-icons";

export function KnowledgeFrequency({ stats, subject = "知识点", className = "stats-frequency", children }) {
  const [query, setQuery] = useState("");
  const chartRef = useRef(null);
  const rows = stats.rows.map(([name, count], index) => ({ name, count, rank: index + 1 }));
  const matches = rows.filter(({ name }) => name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  useEffect(() => { if (chartRef.current) chartRef.current.scrollTop = 0; }, [query]);

  return (
    <Card title={`${subject}出现频率`} className={`section-card stats-frequency ${className}`}>
      {children}
      {rows.length ? <>
        {rows.length > 6 && <Input
          className="frequency-search"
          aria-label={`搜索${subject}`}
          placeholder={`搜索${subject}`}
          prefix={<IconSearch />}
          showClear
          value={query}
          onChange={setQuery}
        />}
        <div className="frequency-columns" aria-hidden="true"><span>题数 / 占比</span></div>
        <div ref={chartRef} className="frequency-scroll" role="region" aria-label={`${subject}排名，可上下滚动`} tabIndex={0}>
        <ol className="frequency-chart" aria-label={`${subject}按出现频率从高到低排列`}>
          {matches.map(({ name, count, rank }) => {
            const percent = stats.confirmed ? count / stats.confirmed * 100 : 0;
            return <li key={name} className="frequency-item" value={rank}>
              <span className="frequency-rank" aria-hidden="true">{rank}</span>
              <div className="frequency-data">
                <div className="frequency-label">
                  <span className="frequency-name">{name}</span>
                  <span className="frequency-value"><b>{count} 道</b><span>{percent.toFixed(1)}%</span></span>
                </div>
                <div className="frequency-track" aria-hidden="true"><span style={{ width: `${percent}%` }} /></div>
              </div>
            </li>;
          })}
        </ol>
        </div>
        {query.trim() && <p className="frequency-result" role="status">{matches.length
          ? `匹配 ${matches.length} 项`
          : `没有匹配的${subject}，试试其他关键词。`}</p>}
        {!matches.length && <Button onClick={() => setQuery("")}>清空搜索</Button>}
      </> : <p className="frequency-empty" role="status">{stats.confirmed
        ? `当前题目暂无可统计的${subject}，请补充标签或解析。`
        : "暂无统计样本，请调整筛选或统计口径。"}</p>}
    </Card>
  );
}
