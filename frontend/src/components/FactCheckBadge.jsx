import React from 'react';
import { ShieldCheck, AlertTriangle } from './Icons';

const STATUS_META = {
  verified: {
    label: 'Verified in Notes',
    darkBox: 'bg-emerald-500/10 border-emerald-500/25 text-emerald-200',
    lightBox: 'bg-emerald-50 border-emerald-200 text-emerald-900',
    darkBadge: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
    lightBadge: 'bg-emerald-100 text-emerald-800 border-emerald-300',
    iconColor: 'text-emerald-400',
  },
  partially_verified: {
    label: 'Partially Supported',
    darkBox: 'bg-amber-500/10 border-amber-500/25 text-amber-100',
    lightBox: 'bg-amber-50 border-amber-200 text-amber-900',
    darkBadge: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
    lightBadge: 'bg-amber-100 text-amber-800 border-amber-300',
    iconColor: 'text-amber-400',
  },
  unverified: {
    label: 'Not Found in Notes',
    darkBox: 'bg-rose-500/10 border-rose-500/25 text-rose-100',
    lightBox: 'bg-rose-50 border-rose-200 text-rose-900',
    darkBadge: 'bg-rose-500/20 text-rose-300 border-rose-500/30',
    lightBadge: 'bg-rose-100 text-rose-800 border-rose-300',
    iconColor: 'text-rose-400',
  },
  no_note: {
    label: 'No Source Note',
    darkBox: 'bg-white/5 border-white/10 text-gray-300',
    lightBox: 'bg-slate-100 border-slate-200 text-slate-700',
    darkBadge: 'bg-white/10 text-gray-300 border-white/15',
    lightBadge: 'bg-slate-200 text-slate-700 border-slate-300',
    iconColor: 'text-slate-400',
  },
};

export default function FactCheckBadge({ verification, isDark = true }) {
  if (!verification) return null;

  const statusKey = STATUS_META[verification.status] ? verification.status : 'unverified';
  const meta = STATUS_META[statusKey];
  const confidence = typeof verification.confidence === 'number' ? verification.confidence : null;

  return (
    <div className={`mt-3 p-3 rounded-xl border text-xs space-y-2 ${isDark ? meta.darkBox : meta.lightBox}`}>
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${isDark ? meta.darkBadge : meta.lightBadge}`}>
          {statusKey === 'verified' ? (
            <ShieldCheck className={`w-3.5 h-3.5 ${meta.iconColor}`} />
          ) : (
            <AlertTriangle className={`w-3.5 h-3.5 ${meta.iconColor}`} />
          )}
          <span>{meta.label}</span>
          {confidence !== null && statusKey !== 'no_note' && (
            <span className="font-mono opacity-85">· {confidence}%</span>
          )}
        </span>

        {verification.note_title && (
          <span className={`text-[10px] font-mono truncate max-w-[200px] ${isDark ? 'text-gray-400' : 'text-slate-500'}`}>
            Source: {verification.note_title}
          </span>
        )}
      </div>

      {verification.verdict && (
        <p className="leading-relaxed text-[11.5px]">{verification.verdict}</p>
      )}

      {verification.source_quote && (
        <div className={`p-2 rounded-lg border-l-2 border-[#2563EB] text-[11px] italic ${
          isDark ? 'bg-black/25 text-gray-300' : 'bg-white/80 text-slate-700'
        }`}>
          <span className="not-italic font-semibold text-[#2563EB] mr-1">Note Excerpt:</span>
          &ldquo;{verification.source_quote}&rdquo;
        </div>
      )}

      {verification.discrepancy && (
        <p className={`text-[11px] ${isDark ? 'text-amber-300/90' : 'text-amber-800'}`}>
          <span className="font-semibold">Gap / Caution: </span>
          {verification.discrepancy}
        </p>
      )}
    </div>
  );
}
