import React from 'react';
import { ShieldCheck, AlertTriangle } from './Icons';

const STATUS_META = {
  verified: {
    label: 'Verified in Notes',
    darkBox: 'bg-emerald-500/10 border-emerald-500/25 text-emerald-100',
    lightBox: 'bg-emerald-50 border-emerald-300 text-slate-800',
    darkBadge: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
    lightBadge: 'bg-emerald-100 text-emerald-800 border-emerald-300',
    darkIcon: 'text-emerald-400',
    lightIcon: 'text-emerald-700',
  },
  partially_verified: {
    label: 'Partially Supported',
    darkBox: 'bg-amber-500/10 border-amber-500/25 text-amber-100',
    lightBox: 'bg-amber-50 border-amber-300 text-slate-800',
    darkBadge: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
    lightBadge: 'bg-amber-100 text-amber-900 border-amber-300',
    darkIcon: 'text-amber-400',
    lightIcon: 'text-amber-700',
  },
  unverified: {
    label: 'Not Found in Notes',
    darkBox: 'bg-rose-500/10 border-rose-500/25 text-rose-100',
    lightBox: 'bg-rose-50 border-rose-300 text-slate-800',
    darkBadge: 'bg-rose-500/20 text-rose-300 border-rose-500/30',
    lightBadge: 'bg-rose-100 text-rose-800 border-rose-300',
    darkIcon: 'text-rose-400',
    lightIcon: 'text-rose-700',
  },
  no_note: {
    label: 'No Source Note',
    darkBox: 'bg-white/5 border-white/10 text-gray-300',
    lightBox: 'bg-slate-100 border-slate-300 text-slate-800',
    darkBadge: 'bg-white/10 text-gray-300 border-white/15',
    lightBadge: 'bg-slate-200 text-slate-700 border-slate-300',
    darkIcon: 'text-slate-400',
    lightIcon: 'text-slate-600',
  },
};

export default function FactCheckBadge({ verification, isDark = true }) {
  if (!verification) return null;

  const statusKey = STATUS_META[verification.status] ? verification.status : 'unverified';
  const meta = STATUS_META[statusKey];
  const confidence = typeof verification.confidence === 'number' ? verification.confidence : null;
  const iconCls = isDark ? meta.darkIcon : meta.lightIcon;

  return (
    <div className={`mt-3 p-3.5 rounded-xl border text-xs space-y-2 ${isDark ? meta.darkBox : meta.lightBox}`}>
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${isDark ? meta.darkBadge : meta.lightBadge}`}>
          {statusKey === 'verified' ? (
            <ShieldCheck className={`w-3.5 h-3.5 ${iconCls}`} />
          ) : (
            <AlertTriangle className={`w-3.5 h-3.5 ${iconCls}`} />
          )}
          <span>{meta.label}</span>
          {confidence !== null && statusKey !== 'no_note' && (
            <span className="font-mono opacity-90">· {confidence}%</span>
          )}
        </span>

        {verification.note_title && (
          <span className={`text-[10px] font-mono truncate max-w-[220px] ${isDark ? 'text-gray-400' : 'text-slate-600'}`}>
            Source: {verification.note_title}
          </span>
        )}
      </div>

      {verification.verdict && (
        <p className={`leading-relaxed text-xs ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
          {verification.verdict}
        </p>
      )}

      {verification.source_quote && (
        <div className={`p-2.5 rounded-lg border text-[11.5px] italic leading-relaxed ${
          isDark
            ? 'bg-black/25 border-white/10 border-l-2 border-l-[#2563EB] text-slate-200'
            : 'bg-white border-slate-200 border-l-2 border-l-[#2563EB] text-slate-700'
        }`}>
          <span className={`not-italic font-semibold mr-1.5 ${isDark ? 'text-blue-400' : 'text-[#1D4ED8]'}`}>
            Note Excerpt:
          </span>
          &ldquo;{verification.source_quote}&rdquo;
        </div>
      )}

      {verification.discrepancy && (
        <p className={`text-[11px] leading-relaxed ${isDark ? 'text-amber-300' : 'text-amber-900'}`}>
          <span className="font-semibold">Gap / Caution: </span>
          {verification.discrepancy}
        </p>
      )}
    </div>
  );
}
