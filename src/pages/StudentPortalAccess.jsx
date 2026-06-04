import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AlertCircle, LogIn } from 'lucide-react'
import { studentService, formatSupabaseError } from '../services/supabase'

export default function StudentPortalAccess() {
  const navigate = useNavigate()
  const [form, setForm] = useState({ admission_code: '' })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const submit = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const data = await studentService.accessPortalByCode(form.admission_code)
      // Store student ID in sessionStorage for later use
      sessionStorage.setItem('student_id', data.id)
      sessionStorage.setItem('student_name', data.full_name)
      navigate(`/student/portal/${data.portal_token}`)
    } catch (err) {
      setError(formatSupabaseError(err, 'Could not access student portal'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4 py-8">
      <form onSubmit={submit} className="w-full max-w-md bg-white border border-gray-200 rounded-lg p-6 sm:p-8 shadow-sm">
        {/* Branding */}
        <div className="text-center mb-6">
          <h1 className="text-2xl font-bold text-gray-900 tracking-tight">Reliable Tuition Centre</h1>
          <div className="flex justify-center mt-4 mb-2">
            <img src="/rbl-logo.jpeg" alt="Reliable Tuition Centre" className="h-16 w-16 rounded-lg object-cover" />
          </div>
          <p className="text-sm text-gray-500 font-medium mt-2">Student Portal</p>
        </div>

        {error && (
          <div className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm font-semibold flex gap-2">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="mt-5 space-y-3">
          <input
            required
            value={form.admission_code}
            onChange={(e) => setForm(f => ({ ...f, admission_code: e.target.value.toUpperCase() }))}
            placeholder="Admission code (e.g. AB27)"
            className="w-full px-3.5 py-2.5 rounded-lg border border-gray-200 text-sm uppercase tracking-wide focus:outline-none focus:ring-2 focus:ring-orange-100 focus:border-[#f97316]"
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="mt-5 w-full py-2.5 rounded-lg bg-[#f97316] hover:bg-orange-600 text-white text-sm font-bold disabled:opacity-50 flex items-center justify-center gap-1.5 transition-colors"
        >
          <LogIn className="w-4 h-4" />
          {loading ? 'Verifying…' : 'Open Portal'}
        </button>
      </form>
    </div>
  )
}

