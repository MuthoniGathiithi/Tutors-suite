import React from 'react'

export default function TextAnswerBlock({
  value,
  onChange,
  placeholder = 'Write your response here...',
  minRows = 4
}) {
  return (
    <textarea
      className="w-full min-h-[120px] p-4 text-base bg-white border-2 border-slate-200 rounded-xl shadow-xs focus:outline-none focus:border-slate-800 focus:ring-0 placeholder-slate-300 text-slate-900 resize-y transition-all font-medium leading-relaxed"
      rows={minRows}
      placeholder={placeholder}
      value={value || ''}
      onChange={e => onChange(e.target.value)}
    />
  )
}
