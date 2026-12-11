import React, { useMemo } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { TrendingUp, BarChart3, CheckCircle2, IndianRupee } from 'lucide-react';
import type { ScholarshipApplication } from '../../types';
import { INCOME_BRACKET_OPTIONS, matchesIncomeBracket } from '../../lib/scholarshipFilters';

interface FounderScholarshipChartsProps {
  applications: ScholarshipApplication[];
}

interface TrendPoint {
  monthKey: string;
  label: string;
  approved: number;
  inProgress: number;
  rejected: number;
  total: number;
}

interface BracketPoint {
  id: string;
  bracket: string;
  fullLabel: string;
  approved: number;
  pending: number;
  rejected: number;
  total: number;
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatMonthKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function formatMonthLabel(date: Date): string {
  return `${MONTH_NAMES[date.getMonth()]} '${String(date.getFullYear()).slice(-2)}`;
}

export const FounderScholarshipCharts: React.FC<FounderScholarshipChartsProps> = ({
  applications,
}) => {
  const { trendData, approvalRate, reviewedCount } = useMemo(() => {
    const now = new Date();
    const bucketMap = new Map<string, TrendPoint>();

    // Seed last 6 calendar months so the timeline axis is always balanced and readable
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = formatMonthKey(d);
      bucketMap.set(key, {
        monthKey: key,
        label: formatMonthLabel(d),
        approved: 0,
        inProgress: 0,
        rejected: 0,
        total: 0,
      });
    }

    let approvedTotal = 0;
    let rejectedTotal = 0;

    for (const app of applications) {
      const ts = Number(app.createdAt || Date.now());
      const d = new Date(ts);
      const key = formatMonthKey(d);
      if (!bucketMap.has(key)) {
        bucketMap.set(key, {
          monthKey: key,
          label: formatMonthLabel(d),
          approved: 0,
          inProgress: 0,
          rejected: 0,
          total: 0,
        });
      }
      const entry = bucketMap.get(key)!;
      entry.total += 1;
      if (app.status === 'approved') {
        entry.approved += 1;
        approvedTotal += 1;
      } else if (app.status === 'rejected') {
        entry.rejected += 1;
        rejectedTotal += 1;
      } else {
        entry.inProgress += 1;
      }
    }

    const sorted = Array.from(bucketMap.values())
      .sort((a, b) => a.monthKey.localeCompare(b.monthKey))
      .slice(-8);

    const reviewed = approvedTotal + rejectedTotal;
    const rate = reviewed > 0 ? Math.round((approvedTotal / reviewed) * 100) : 0;

    return {
      trendData: sorted,
      approvalRate: rate,
      reviewedCount: reviewed,
    };
  }, [applications]);

  const { bracketData, dominantBracket } = useMemo(() => {
    const concreteBrackets = INCOME_BRACKET_OPTIONS.filter((o) => o.id !== 'all');
    const rows: BracketPoint[] = concreteBrackets.map((opt) => {
      let approved = 0;
      let pending = 0;
      let rejected = 0;

      for (const app of applications) {
        if (!matchesIncomeBracket(app.annualFamilyIncome, opt.id)) continue;
        if (app.status === 'approved') approved += 1;
        else if (app.status === 'rejected') rejected += 1;
        else pending += 1;
      }

      return {
        id: opt.id,
        bracket: opt.shortLabel,
        fullLabel: opt.label,
        approved,
        pending,
        rejected,
        total: approved + pending + rejected,
      };
    });

    // Include Direct Founder Grants that have no annual income declared
    const directApps = applications.filter((a) => Number(a.annualFamilyIncome || 0) <= 0);
    if (directApps.length > 0) {
      rows.push({
        id: 'direct_grant',
        bracket: 'Direct Grant',
        fullLabel: 'Direct Founder Grants (No Income Form)',
        approved: directApps.filter((a) => a.status === 'approved').length,
        pending: directApps.filter((a) => a.status !== 'approved' && a.status !== 'rejected').length,
        rejected: directApps.filter((a) => a.status === 'rejected').length,
        total: directApps.length,
      });
    }

    const top = [...rows].sort((a, b) => b.total - a.total)[0];
    return {
      bracketData: rows,
      dominantBracket: top && top.total > 0 ? `${top.bracket} (${top.total})` : 'No data yet',
    };
  }, [applications]);

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
      {/* Chart 1: Scholarship Approval Trends */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-2 mb-4">
          <div>
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-100 dark:border-emerald-900 flex items-center justify-center text-emerald-700 dark:text-emerald-400">
                <TrendingUp className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Scholarship Approval Trends
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Monthly applications approved, in verification, or rejected
                </p>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-2.5 py-1 font-semibold text-emerald-800 dark:text-emerald-300">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              {reviewedCount > 0 ? `${approvalRate}% approval rate` : 'Awaiting reviews'}
            </span>
          </div>
        </div>

        <div className="h-[245px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={trendData} margin={{ top: 8, right: 12, left: -18, bottom: 2 }}>
              <defs>
                <linearGradient id="schApprovedGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#10b981" stopOpacity={0.32} />
                  <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
                </linearGradient>
                <linearGradient id="schProgressGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.28} />
                  <stop offset="95%" stopColor="#f59e0b" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#cbd5e1" strokeOpacity={0.45} vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: '#64748b' }}
                axisLine={{ stroke: '#cbd5e1' }}
                tickLine={false}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fontSize: 11, fill: '#64748b' }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#ffffff',
                  borderColor: '#e2e8f0',
                  borderRadius: '12px',
                  fontSize: '12px',
                  color: '#0f172a',
                  boxShadow: '0 8px 24px -6px rgba(15, 23, 42, 0.12)',
                }}
              />
              <Legend
                iconType="circle"
                wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }}
              />
              <Area
                type="monotone"
                dataKey="approved"
                name="Approved"
                stroke="#059669"
                strokeWidth={2.2}
                fill="url(#schApprovedGrad)"
                activeDot={{ r: 5 }}
              />
              <Area
                type="monotone"
                dataKey="inProgress"
                name="Pending / Verifying"
                stroke="#d97706"
                strokeWidth={2}
                fill="url(#schProgressGrad)"
                activeDot={{ r: 4 }}
              />
              <Area
                type="monotone"
                dataKey="rejected"
                name="Rejected"
                stroke="#e11d48"
                strokeWidth={1.6}
                fillOpacity={0}
                strokeDasharray="4 3"
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Chart 2: Income Bracket Distribution */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-100 dark:border-blue-900 flex items-center justify-center text-blue-700 dark:text-blue-400">
              <BarChart3 className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Income Bracket Distribution
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Verified beneficiaries vs pending applications across family income tiers
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-slate-200">
            <IndianRupee className="w-3 h-3 text-slate-500 dark:text-slate-400" />
            Top: {dominantBracket}
          </span>
        </div>

        <div className="h-[245px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={bracketData} margin={{ top: 8, right: 12, left: -18, bottom: 2 }} barGap={3}>
              <CartesianGrid strokeDasharray="3 3" stroke="#cbd5e1" strokeOpacity={0.45} vertical={false} />
              <XAxis
                dataKey="bracket"
                tick={{ fontSize: 11, fill: '#64748b' }}
                axisLine={{ stroke: '#cbd5e1' }}
                tickLine={false}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fontSize: 11, fill: '#64748b' }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                cursor={{ fill: 'rgba(148, 163, 184, 0.16)' }}
                contentStyle={{
                  backgroundColor: '#ffffff',
                  borderColor: '#e2e8f0',
                  borderRadius: '12px',
                  fontSize: '12px',
                  color: '#0f172a',
                  boxShadow: '0 8px 24px -6px rgba(15, 23, 42, 0.12)',
                }}
                labelFormatter={(_label, payload) =>
                  payload?.[0]?.payload?.fullLabel || String(_label)
                }
              />
              <Legend
                iconType="circle"
                wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }}
              />
              <Bar
                dataKey="approved"
                name="Approved Beneficiaries"
                stackId="a"
                fill="#10b981"
                radius={[0, 0, 0, 0]}
                maxBarSize={38}
              />
              <Bar
                dataKey="pending"
                name="Pending / Verifying"
                stackId="a"
                fill="#3b82f6"
                radius={[0, 0, 0, 0]}
                maxBarSize={38}
              />
              <Bar
                dataKey="rejected"
                name="Rejected"
                stackId="a"
                fill="#cbd5e1"
                radius={[6, 6, 0, 0]}
                maxBarSize={38}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
};
