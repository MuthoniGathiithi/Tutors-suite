import React from 'react'

export default function DateTime24Input({ value, onChange, className = '' }) {
  // value expected in local input format 'YYYY-MM-DDTHH:MM' or empty string
  const handleChange = (e) => onChange && onChange(e.target.value)

  return (
    <input
      type="datetime-local"
      className={`w-full px-3 py-2 rounded-xl border-2 border-gray-200 bg-white text-black ${className}`}
      value={value || ''}
      onChange={handleChange}
    />
  )
}
