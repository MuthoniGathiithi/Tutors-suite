import React, { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import {
  AlertCircle, CheckCircle, Clock, BookMarked,
  LogOut, BarChart3, User, FileText,
  Menu, Home, X
} from 'lucide-react'
import { studentService, formatSupabaseError } from '../services/supabase'

const SUBJECT_GRADIENTS = [
  { from: '#f97316', to: '#ec4899' },
  { from: '#6366f1', to: '#a855f7' },
  { from: '#06b6d4', to: '#3b82f6' },
  { from: '#f43f5e', to: '#f97316' },
  { from: '#8b5cf6', to: '#ec4899' },
]

function getSubjectGradient(index) {
  return SUBJECT_GRADIENTS[index % SUBJECT_GRADIENTS.length]
}

function AssessmentBadge({ assessment, tutorName, token, navigate }) {
  const now = new Date()
  const dueDate = assessment.end_time ? new Date(assessment.end_time) : null
  const isOverdue = dueDate && dueDate < now && !assessment.submitted_at
  const isLateAllowed = assessment.allow_late_submissions && isOverdue
  const isAssignment = assessment.assessment_type === 'assignment'

  const handleAttempt = () => {
    if (isAssignment) {
      navigate(`/student/portal/${token}/subject/${assessment.subject_id}`)
    } else {
      navigate(`/join?exam=${assessment.id}&from_portal=1`)
    }
  }

  return (
    <div className="bg-white rounded-lg border border-gray-200 p-3 flex items-start justify-between gap-3 hover:border-orange-300 transition-colors cursor-pointer" onClick={handleAttempt}>
      <div className="flex-1 min-w-0">
        <h4 className="font-semibold text-sm text-gray-900 truncate">{assessment.title}</h4>
        <p className="text-xs text-gray-500 mt-0.5">{assessment.subject_name || assessment.subject?.name}</p>
        <p className="text-xs text-gray-600 font-medium mt-1">{tutorName}</p>
      </div>
      <div className="flex-shrink-0 text-right">
        {isLateAllowed ? (
          <span className="inline-block px-2.5 py-1 rounded-full bg-purple-50 text-purple-700 text-xs font-bold border border-purple-200">Reopened</span>
        ) : isOverdue ? (
          <span className="inline-block px-2.5 py-1 rounded-full bg-red-50 text-red-700 text-xs font-bold border border-red-200">Overdue</span>
        ) : !assessment.submitted_at ? (
          <button
            onClick={(e) => { e.stopPropagation(); handleAttempt(); }}
            className="inline-block px-2.5 py-1 rounded-full bg-[#f97316] hover:bg-orange-600 text-white text-xs font-bold transition-colors"
          >
            Attempt Now
          </button>
        ) : (
          <span className="inline-block px-2.5 py-1 rounded-full bg-green-50 text-green-700 text-xs font-bold border border-green-200">Done</span>
        )}
      </div>
    </div>
  )
}

export default function StudentPortal() {
  const { token } = useParams()
  const navigate = useNavigate()

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [student, setStudent] = useState(null)
  const [subjects, setSubjects] = useState([])
  const [upcomingAssessments, setUpcomingAssessments] = useState([])
  const [activeView, setActiveView] = useState('overview')
  const [sidebarOpen, setSidebarOpen] = useState(false)

  useEffect(() => {
    if (!token) { setError('Invalid portal link.'); setLoading(false); return }
    loadPortal()
  }, [token])

  const loadPortal = async () => {
    setLoading(true)
    try {
      const data = await studentService.getPortalData(token)
      setStudent(data.student)
      setSubjects(data.subjects || [])

      const now = new Date()
      const sevenDaysLater = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000)

      const allAssessments = (data.subjects || []).flatMap(s => [
        ...(s.upcoming || []),
        ...(s.available || []),
        ...(s.inProgress || []),
      ]).filter(a => {
        const endTime = a.end_time ? new Date(a.end_time) : null
        return endTime && endTime <= sevenDaysLater
      })

      setUpcomingAssessments(allAssessments.slice(0, 5))

      sessionStorage.setItem('student_name', data.student.full_name)
      sessionStorage.setItem('portal_token', token)
    } catch (err) {
      setError(formatSupabaseError(err, 'Could not load portal'))
    } finally {
      setLoading(false)
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="w-8 h-8 border-2 border-orange-200 border-t-[#f97316] rounded-full animate-spin mx-auto mb-3" />
          <p className="text-gray-600 text-sm font-bold">Loading portal…</p>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-6">
        <div className="bg-white rounded-lg border border-gray-200 p-8 max-w-md w-full text-center shadow-sm">
          <AlertCircle className="w-12 h-12 text-red-400 mx-auto mb-4" />
          <h2 className="font-bold text-gray-900 mb-2">Error</h2>
          <p className="text-gray-600 text-sm mb-4">{error}</p>
          <button
            onClick={() => navigate('/')}
            className="w-full px-4 py-2 rounded-lg bg-[#f97316] hover:bg-orange-600 text-white font-bold text-sm"
          >
            Return Home
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50 flex">

      {/* Mobile sidebar toggle */}
      <button
        onClick={() => setSidebarOpen(!sidebarOpen)}
        className="lg:hidden fixed top-4 left-4 z-50 p-2 rounded-lg bg-white border border-gray-200 shadow-sm hover:shadow-md transition-shadow"
      >
        {sidebarOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
      </button>

      {/* Sidebar */}
      <aside className={`
        fixed lg:static inset-y-0 left-0 z-40 w-64 bg-white border-r border-gray-200
        transform transition-transform duration-300 ease-in-out
        ${sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}
      `}>
        <div className="h-full flex flex-col">
          {/* Logo area */}
          <div className="h-20 border-b border-gray-200 flex items-center px-6">
            <img src="/rbl-logo.jpeg" alt="Student Portal" className="h-12 w-12 rounded-lg object-cover border border-orange-100 mr-3" />
            <div>
              <p className="text-sm font-bold text-[#1a2744]">Student Portal</p>
              <p className="text-xs text-gray-500">{student?.full_name || 'Student'}</p>
            </div>
          </div>

          {/* Navigation */}
          <nav className="flex-1 p-4 space-y-1">
            <NavLink
              icon={<Home className="w-5 h-5" />}
              label="Overview"
              active={activeView === 'overview'}
              onClick={() => { setActiveView('overview'); setSidebarOpen(false) }}
            />
            <NavLink
              icon={<User className="w-5 h-5" />}
              label="Student Information"
              active={activeView === 'profile'}
              onClick={() => { setActiveView('profile'); setSidebarOpen(false) }}
            />
            <NavLink
              icon={<BarChart3 className="w-5 h-5" />}
              label="Performance Reports"
              active={activeView === 'reports'}
              onClick={() => { setActiveView('reports'); setSidebarOpen(false) }}
            />
          </nav>

          {/* Exit */}
          <div className="p-4 border-t border-gray-200">
            <button
              onClick={() => navigate('/')}
              className="w-full flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-bold text-gray-600 hover:bg-gray-50 transition-all"
            >
              <LogOut className="w-5 h-5" />
              Exit Portal
            </button>
          </div>
        </div>
      </aside>

      {/* Main content */}
      <div className="flex-1 flex flex-col min-h-screen">
        {/* Header */}
        <header className="bg-white border-b border-gray-200 sticky top-0 z-30">
          <div className="px-4 sm:px-6 lg:pl-6 pl-16 py-4 flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-bold text-[#1a2744]">Welcome, {student?.full_name}</h1>
              <p className="text-sm text-gray-500 mt-0.5">Student Portal</p>
            </div>
          </div>
        </header>

        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8">
          {activeView === 'overview' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">

              {/* Left: Subjects + Upcoming */}
              <div className="lg:col-span-2 space-y-8">

                {/* Subjects Grid */}
                <section>
                  <h2 className="text-xl font-bold text-gray-900 mb-4">Your Subjects</h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {subjects.map((item, idx) => {
                      const grad = getSubjectGradient(idx)
                      return (
                        <button
                          key={item.subject.id}
                          onClick={() => navigate(`/student/portal/${token}/subject/${item.subject.id}`)}
                          className="group relative overflow-hidden rounded-2xl p-6 text-left transition-all hover:shadow-xl hover:-translate-y-0.5 active:scale-[0.98]"
                          style={{ background: `linear-gradient(135deg, ${grad.from}, ${grad.to})` }}
                        >
                          {/* SVG geometry lines */}
                          <svg className="absolute inset-0 w-full h-full" viewBox="0 0 300 140" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
                            <circle cx="240" cy="-10" r="90" fill="none" stroke="rgba(255,255,255,0.15)" strokeWidth="1.5"/>
                            <circle cx="240" cy="-10" r="60" fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="1"/>
                            <circle cx="240" cy="-10" r="130" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="1"/>
                            <line x1="0" y1="100" x2="180" y2="0" stroke="rgba(255,255,255,0.1)" strokeWidth="1"/>
                            <line x1="60" y1="140" x2="300" y2="30" stroke="rgba(255,255,255,0.08)" strokeWidth="1"/>
                          </svg>

                          {/* Card number dots */}
                          <div className="relative flex items-center gap-1 mb-4">
                            {[...Array(4)].map((_, i) => (
                              <span key={i} className="flex gap-0.5">
                                {[...Array(4)].map((_, j) => (
                                  <span key={j} className="w-1 h-1 rounded-full bg-white opacity-60 inline-block" />
                                ))}
                                {i < 3 && <span className="w-2" />}
                              </span>
                            ))}
                          </div>

                          <div className="relative">
                            <h3 className="font-bold text-white text-base mb-1 drop-shadow-sm">{item.subject.name}</h3>
                            <p className="text-xs text-white/70 font-medium">
                              {item.tutor?.full_name || item.tutor?.email || 'Not assigned'}
                            </p>
                          </div>
                        </button>
                      )
                    })}
                  </div>
                </section>

                {/* Upcoming Events */}
                <section>
                  <h2 className="text-xl font-bold text-gray-900 mb-4">Upcoming Events</h2>
                  {upcomingAssessments.length === 0 ? (
                    <div className="bg-white rounded-lg border border-gray-200 p-8 text-center">
                      <FileText className="w-8 h-8 text-gray-300 mx-auto mb-2" />
                      <p className="text-gray-500 text-sm">No upcoming assessments</p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {upcomingAssessments.map((assessment) => (
                        <AssessmentBadge
                          key={assessment.id}
                          assessment={assessment}
                          tutorName={subjects.find(s => s.subject.id === assessment.subject_id)?.tutor?.full_name || 'Tutor'}
                          token={token}
                          navigate={navigate}
                        />
                      ))}
                    </div>
                  )}
                </section>

              </div>


            </div>
          )}

          {activeView === 'profile' && (
            <div className="max-w-2xl space-y-6">
              <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
                <h2 className="text-xl font-bold text-gray-900 mb-6">Student Information</h2>
                <div className="space-y-4 border-b border-gray-200 pb-6 mb-6">
                  <div>
                    <p className="text-xs font-bold text-gray-500 uppercase tracking-wide">Full Name</p>
                    <p className="text-sm font-semibold text-gray-900 mt-0.5">{student?.full_name}</p>
                  </div>
                  <div>
                    <p className="text-xs font-bold text-gray-500 uppercase tracking-wide">Admission Code</p>
                    <p className="text-sm font-semibold font-mono text-gray-900 mt-0.5">{student?.admission_number || '—'}</p>
                  </div>
                </div>
                <div>
                  <p className="text-xs font-bold text-gray-500 uppercase tracking-wide mb-3">Enrolled Subjects</p>
                  <div className="space-y-2">
                    {subjects.map(item => (
                      <div key={item.subject.id} className="p-3 bg-gray-50 rounded-lg border border-gray-200">
                        <p className="text-sm font-semibold text-gray-900">{item.subject.name}</p>
                        <p className="text-xs text-gray-600 mt-0.5">Tutor: {item.tutor?.full_name || item.tutor?.email || 'Not assigned'}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeView === 'reports' && (
            <div className="max-w-2xl">
              <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm text-center">
                <BarChart3 className="w-10 h-10 text-gray-300 mx-auto mb-3" />
                <p className="text-gray-700 font-semibold mb-1">Performance Report</p>
                <p className="text-gray-500 text-sm mb-4">View your full performance report</p>
                <button
                  onClick={() => navigate(`/student/report/${token}`)}
                  className="px-6 py-2.5 rounded-lg bg-[#1a2744] hover:bg-[#0f1829] text-white font-bold text-sm inline-flex items-center gap-2 transition-colors"
                >
                  <BarChart3 className="w-4 h-4" /> Open Report
                </button>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  )
}

function NavLink({ icon, label, active, onClick }) {
  return (
    <button
      onClick={onClick}
      className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-bold transition-all ${
        active
          ? 'bg-[#1a2744] text-white'
          : 'text-gray-600 hover:bg-gray-50 hover:text-[#1a2744]'
      }`}
    >
      {icon}
      {label}
    </button>
  )
}