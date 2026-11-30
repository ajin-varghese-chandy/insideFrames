import React from 'react';
import { Card } from 'flowbite-react';

const metricTheme = {
  root: { children: 'flex h-full flex-col gap-3 p-4 sm:p-5' },
};

export default function MetricCard({ label, value, icon: Icon, iconClass = 'bg-blue-50 text-blue-700' }) {
  return (
    <Card className="min-w-0 rounded-xl shadow-sm" theme={metricTheme}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium text-gray-600">{label}</p>
        <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${iconClass}`}>
          <Icon size={17} aria-hidden="true" />
        </span>
      </div>
      <p className="text-2xl font-bold tabular-nums tracking-tight text-gray-900">{value ?? '—'}</p>
    </Card>
  );
}
