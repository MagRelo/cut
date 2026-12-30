import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import {
  segmentButtonClassName,
  tabButtonClassName,
  tabListClassName,
} from "../lib/tabStyles";

const ROUND_OPTIONS = [1, 2, 3, 4] as const;

function TabRowDemo() {
  const [selected, setSelected] = useState<"lineups" | "predictions" | "results">("lineups");
  const tabs = [
    { id: "lineups" as const, label: "Lineups" },
    { id: "predictions" as const, label: "Predictions" },
    { id: "results" as const, label: "Results" },
  ];

  return (
    <div className="w-full max-w-md">
      <div className={tabListClassName()} role="tablist">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={selected === tab.id}
            className={tabButtonClassName(selected === tab.id)}
            onClick={() => setSelected(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <p className="mt-3 text-sm text-gray-600">Active tab: {selected}</p>
    </div>
  );
}

function SegmentRowDemo() {
  const [round, setRound] = useState<(typeof ROUND_OPTIONS)[number]>(1);

  return (
    <div className="w-full max-w-md">
      <div className={tabListClassName()} role="tablist" aria-label="Round">
        {ROUND_OPTIONS.map((r) => (
          <button
            key={r}
            type="button"
            role="tab"
            aria-selected={round === r}
            className={segmentButtonClassName(round === r)}
            onClick={() => setRound(r)}
          >
            R{r}
          </button>
        ))}
      </div>
      <p className="mt-3 text-sm text-gray-600">Selected round: {round}</p>
    </div>
  );
}

function CompactTabsDemo() {
  const [selected, setSelected] = useState(0);
  const labels = ["All", "Mine"];

  return (
    <div className="w-full max-w-xs">
      <div className={tabListClassName()}>
        {labels.map((label, index) => (
          <button
            key={label}
            type="button"
            className={tabButtonClassName(selected === index, { compact: true })}
            onClick={() => setSelected(index)}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

function IntegratedCardTabsDemo() {
  const [selected, setSelected] = useState<"contest" | "commentary">("contest");
  const tabs = [
    { id: "contest" as const, label: "Contest" },
    { id: "commentary" as const, label: "Commentary" },
  ];

  return (
    <div className="w-full max-w-md overflow-hidden rounded-md border border-slate-300 bg-white shadow-sm">
      <div className="px-4 py-3">
        <p className="font-display text-lg font-bold text-slate-900">US Open</p>
        <p className="font-display text-sm text-slate-600">BattleBots</p>
      </div>
      <div className={tabListClassName()} role="tablist">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={selected === tab.id}
            className={tabButtonClassName(selected === tab.id)}
            onClick={() => setSelected(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div className="p-4">
        <p className="text-sm text-slate-700">Active tab: {selected}</p>
      </div>
    </div>
  );
}

const meta = {
  title: "Patterns/Segment tabs",
  parameters: {
    layout: "padded",
  },
} satisfies Meta;

export default meta;

type Story = StoryObj;

export const TabRow: Story = {
  render: () => <TabRowDemo />,
};

export const IntegratedCardTabs: Story = {
  render: () => <IntegratedCardTabsDemo />,
};

export const SegmentRow: Story = {
  render: () => <SegmentRowDemo />,
};

export const CompactTabs: Story = {
  render: () => <CompactTabsDemo />,
};
