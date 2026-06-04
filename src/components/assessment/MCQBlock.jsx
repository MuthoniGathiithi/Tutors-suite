import React from 'react'
import { CheckCircle } from 'lucide-react'

export default function MCQBlock({ questionId, options, value, onChange, namePrefix = 'q' }) {
  return (
    <div className="space-y-2.5 max-w-2xl">
      {(options || []).filter(Boolean).map((opt, i) => {
        const isChecked = value === opt
        return (
          <label
            key={i}
            className={`flex items-center gap-3 p-3 px-4 rounded-xl border-2 transition-all cursor-pointer select-none ${
              isChecked
                ? 'bg-slate-50 border-slate-800 shadow-xs'
                : 'bg-white border-slate-200 hover:bg-slate-50 hover:border-slate-300'
            }`}
          >
            <input
              type="radio"
              name={`${namePrefix}-${questionId}`}
              value={opt}
              checked={isChecked}
              onChange={() => onChange(opt)}
              className="w-4 h-4 text-slate-800 border-slate-300 focus:ring-slate-700"
            />
            <span className={`text-base font-medium ${isChecked ? 'text-slate-900 font-bold' : 'text-slate-600'}`}>
              {opt}
            </span>
            {isChecked && <CheckCircle className="w-5 h-5 ml-auto text-slate-800 flex-shrink-0" />}
          </label>
        )
      })}
    </div>
  )
}
