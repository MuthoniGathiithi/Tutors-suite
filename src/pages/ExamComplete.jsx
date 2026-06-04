import React from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { CheckCircle } from 'lucide-react'

export default function ExamComplete() {
  const navigate = useNavigate()
  const { state } = useLocation()

  const studentName = state?.studentName || 'Student'
  const examTitle = state?.examTitle || 'the assessment task'

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center p-6 text-gray-800 font-sans antialiased">
      <div className="max-w-md w-full bg-white rounded-lg p-8 border border-gray-200 text-center shadow-sm">
        
        <div className="w-12 h-12 bg-[#f97316] rounded-full flex items-center justify-center mx-auto mb-4">
          <CheckCircle className="w-6 h-6 text-white" />
        </div>
        
        <h1 className="text-xl font-bold text-[#1a2744] tracking-tight">
          Exam Submitted
        </h1>
        
        <p className="text-gray-600 text-sm mt-3 leading-relaxed">
          {studentName}, your answers for <strong>{examTitle}</strong> have been successfully recorded.
        </p>

        {state?.total != null && (
          <p className="text-xs text-gray-500 mt-2 font-medium">
            Answered {state.answered} of {state.total} questions.
          </p>
        )}

        <div className="mt-8">
          <button
            onClick={() => {
              const portalToken = state?.portalToken || sessionStorage.getItem('portal_token')
              if (portalToken) navigate(`/student/portal/${portalToken}`)
              else navigate('/')
            }}
            className="w-full py-2.5 px-4 rounded-lg bg-[#f97316] hover:bg-orange-600 text-white font-bold text-sm transition-colors"
          >
            Return to Portal
          </button>
        </div>

      </div>
    </div>
  )
}
