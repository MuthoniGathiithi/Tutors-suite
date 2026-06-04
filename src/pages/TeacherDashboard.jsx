import React, { useState, useEffect, useCallback } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import {
  Plus, AlertCircle, Trash2,
  BookOpen, FileText, ChevronRight, User,
  LayoutDashboard, Users, RefreshCw,
  Award, ExternalLink, Filter,
  ChevronDown, ChevronUp, ClipboardList,
  Clock, CheckCircle, BookMarked, Calendar, GraduationCap, X
} from 'lucide-react'
import {
  subjectService, authService, formatSupabaseError,
  examService, supabase, tutorService
} from '../services/supabase'
import TeacherSidebar from '../components/TeacherSidebar'

const SUBJECT_GRADIENTS = [
  { from: '#f97316', to: '#ec4899' },
  { from: '#6366f1', to: '#a855f7' },
  { from: '#06b6d4', to: '#3b82f6' },
  { from: '#f43f5e', to: '#f97316' },
  { from: '#8b5cf6', to: '#ec4899' },
]

const PREDEFINED_SUBJECTS = [
  'Agriculture',
  'English',
  'Mathematics',
  'Biology',
  'Physics',
  'Business Studies',
  'Chemistry',
  'Religious Education',
  'Computer Studies',
  'Science',
  'Geography',
  'History',
  'Home Science',
  'Kiswahili',
  'Creative Arts',
  'Environmental Activities',
  'Social Studies',
  'Sign Language',
  'Pre-Technical Studies',
  'French'
]

function getSubjectGradient(idx) {
  return SUBJECT_GRADIENTS[idx % SUBJECT_GRADIENTS.length]
}

function fmtDt(iso) {
  if (!iso) return '—'
  return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

// Stat card component
const StatCard = ({ icon: Icon, label, value, color = '#1a2744' }) => (
  <div className="rounded-lg p-4 flex items-center gap-4 border border-gray-200" style={{ background: '#f4f6fb' }}>
    <div className="w-12 h-12 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: `${color}15`, color }}>
      <Icon className="w-6 h-6" />
    </div>
    <div>
      <p className="text-xs font-semibold text-gray-500 uppercase">{label}</p>
      <p className="text-2xl font-bold" style={{ color: '#1a2744' }}>{value}</p>
    </div>
  </div>
)

function AssessmentsView({ subjects }) {
  const navigate = useNavigate()
  const [allAssessments, setAllAssessments] = useState(null)
  const [loading, setLoading] = useState(true)
  const [filterType, setFilterType] = useState('all')
  const [filterSubject, setFilterSubject] = useState('all')

  useEffect(() => {
    const load = async () => {
      setLoading(true)
      try {
        const results = await Promise.all(
          subjects.map(async sub => {
            try {
              const exams = await examService.getExams(sub.id)
              return (exams || []).map(e => ({ ...e, subjectName: sub.name, subjectId: sub.id }))
            } catch { return [] }
          })
        )
        const flat = results.flat().sort((a, b) => {
          const da = a.created_at || a.start_time || ''
          const db = b.created_at || b.start_time || ''
          return db.localeCompare(da)
        })
        setAllAssessments(flat)
      } catch {
        setAllAssessments([])
      } finally {
        setLoading(false)
      }
    }
    if (subjects.length > 0) load()
    else { setAllAssessments([]); setLoading(false) }
  }, [subjects])

  const filtered = (allAssessments || []).filter(a => {
    const typeOk = filterType === 'all'
      || (filterType === 'exam' && a.assessment_type !== 'assignment')
      || (filterType === 'assignment' && a.assessment_type === 'assignment')
    const subOk = filterSubject === 'all' || a.subjectId === filterSubject
    return typeOk && subOk
  })

  const getStatus = (a) => {
    const now = new Date()
    if (!a.is_published) return { label: 'Draft', bg: '#gray-100', text: '#gray-700' }
    if (a.end_time && new Date(a.end_time) < now) return { label: 'Completed', bg: '#e7f5ed', text: '#066b3d' }
    if (a.start_time && new Date(a.start_time) > now) return { label: 'Scheduled', bg: '#e0f2ff', text: '#0c4a6e' }
    return { label: 'Active', bg: '#fef3c7', text: '#92400e' }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between mb-6 pb-4 border-b border-gray-200">
        <h2 className="text-lg font-bold" style={{ color: '#1a2744' }}>Assessments</h2>
        {!loading && <span className="text-xs font-bold bg-gray-100 text-gray-600 rounded-full px-2.5 py-1">{filtered.length}</span>}
      </div>

      <div className="flex flex-wrap gap-2 mb-4">
        <div className="relative">
          <select value={filterType} onChange={e => setFilterType(e.target.value)}
            className="pl-3 pr-8 py-2 rounded-lg border border-gray-200 text-xs focus:outline-none focus:border-blue-500 appearance-none cursor-pointer bg-white">
            <option value="all">All Types</option>
            <option value="exam">Exams</option>
            <option value="assignment">Assignments</option>
          </select>
          <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3 h-3 text-gray-400 pointer-events-none" />
        </div>
        {subjects.length > 1 && (
          <div className="relative">
            <select value={filterSubject} onChange={e => setFilterSubject(e.target.value)}
              className="pl-3 pr-8 py-2 rounded-lg border border-gray-200 text-xs focus:outline-none focus:border-blue-500 appearance-none cursor-pointer bg-white">
              <option value="all">All Subjects</option>
              {subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3 h-3 text-gray-400 pointer-events-none" />
          </div>
        )}
      </div>

      {loading ? (
        <div className="py-12 text-center">
          <div className="w-5 h-5 border-2 border-gray-300 border-t-blue-500 rounded-full animate-spin mx-auto mb-2" />
          <p className="text-xs text-gray-500">Loading…</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="py-12 text-center border border-dashed border-gray-200 rounded-lg bg-gray-50">
          <ClipboardList className="w-8 h-8 text-gray-300 mx-auto mb-2" />
          <p className="text-xs font-bold text-gray-600">No assessments found</p>
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map((a, idx) => {
            const status = getStatus(a)
            return (
              <div
                key={a.id}
                className="flex items-center justify-between gap-2 p-3 bg-gray-50 rounded-lg border border-gray-200 hover:border-gray-300 cursor-pointer transition-colors"
                onClick={() => navigate(`/teacher/exam/${a.id}/results`)}
              >
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold text-gray-800">{a.title || 'Untitled'}</p>
                  <p className="text-xs text-gray-500 mt-0.5">{a.subjectName}</p>
                </div>
                <span className="text-[10px] font-bold px-2 py-1 rounded shrink-0" style={{ background: status.bg, color: status.text }}>
                  {status.label}
                </span>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

function StudentRow({ index, student, subjects }) {
  const [expanded, setExpanded] = useState(false)
  const [attempts, setAttempts] = useState(null)

  const toggle = async () => {
    setExpanded(!expanded)
    if (!expanded && !attempts) {
      try {
        const { data } = await supabase
          .from('student_exam_attempts')
          .select('id, exam_id, submitted_at, is_submitted')
          .eq('student_id', student.id)
          .order('submitted_at', { ascending: false })
        setAttempts(data || [])
      } catch {
        setAttempts([])
      }
    }
  }

  return (
    <div className="bg-gray-50 rounded-lg border border-gray-200">
      <button
        onClick={toggle}
        className="w-full flex items-center gap-3 px-4 py-3 hover:bg-gray-100 transition-colors text-left group"
      >
        <div className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: '#1a2744' }}>
          <User className="w-3.5 h-3.5 text-white" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-bold text-gray-800">{student.full_name}</p>
          <p className="text-xs text-gray-500 mt-0.5">{student.admission_number || 'No admission code'}</p>
        </div>
        <ChevronDown className={`w-4 h-4 text-gray-400 transition-transform ${expanded ? 'rotate-180' : ''}`} />
      </button>

      {expanded && (
        <div className="border-t border-gray-200 px-4 py-3 space-y-3 bg-white/50">
          <div>
            <p className="text-xs font-bold text-gray-600 mb-2 uppercase tracking-wide">Student Details</p>
            <div className="space-y-2">
              <div>
                <p className="text-[10px] text-gray-500">Full Name</p>
                <p className="text-xs font-semibold text-gray-800">{student.full_name}</p>
              </div>
              <div>
                <p className="text-[10px] text-gray-500">Admission Code</p>
                <p className="text-xs font-mono font-semibold text-gray-800">{student.admission_number || 'Not assigned'}</p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function StudentsView({ subjects }) {
  const [allStudents, setAllStudents] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const load = async () => {
      setLoading(true)
      try {
        let assignedStudents = []
        try {
          assignedStudents = await subjectService.getTutorAssignedStudents()
        } catch {
          assignedStudents = []
        }

        const map = new Map()

        assignedStudents.forEach(st => {
          if (!map.has(st.id)) map.set(st.id, { ...st, subjectIds: new Set() })
        })

        if (subjects.length > 0) {
          const bySubject = await Promise.all(
            subjects.map(async sub => {
              try {
                const students = await subjectService.getSubjectStudents(sub.id)
                return { subjectId: sub.id, students }
              } catch { return { subjectId: sub.id, students: [] } }
            })
          )

          bySubject.forEach(({ subjectId, students }) => {
            students.forEach(st => {
              if (!map.has(st.id)) map.set(st.id, { ...st, subjectIds: new Set() })
              map.get(st.id).subjectIds.add(subjectId)
            })
          })
        }

        setAllStudents([...map.values()].sort((a, b) => (a.full_name || '').localeCompare(b.full_name || '')))
      } catch {
        setAllStudents([])
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [subjects])

  const subjectsWithStudents = subjects.map(s => ({
    ...s,
    students: allStudents ? allStudents.filter(st => st.subjectIds?.has(s.id)) : []
  }))

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between mb-6 pb-4 border-b border-gray-200">
        <h2 className="text-lg font-bold" style={{ color: '#1a2744' }}>Students</h2>
        {!loading && <span className="text-xs font-bold bg-gray-100 text-gray-600 rounded-full px-2.5 py-1">{allStudents?.length || 0}</span>}
      </div>

      {loading ? (
        <div className="py-12 text-center">
          <div className="w-5 h-5 border-2 border-gray-300 border-t-blue-500 rounded-full animate-spin mx-auto mb-2" />
          <p className="text-xs text-gray-500">Loading…</p>
        </div>
      ) : (allStudents?.length || 0) === 0 ? (
        <div className="py-12 text-center border border-dashed border-gray-200 rounded-lg bg-gray-50">
          <Users className="w-8 h-8 text-gray-300 mx-auto mb-2" />
          <p className="text-xs font-bold text-gray-600">No students yet</p>
        </div>
      ) : (
        <div className="space-y-2">
          {allStudents.map((st, i) => (
            <StudentRow key={st.id} index={i + 1} student={st} subjects={subjectsWithStudents} />
          ))}
        </div>
      )}
    </div>
  )
}

export default function TeacherDashboard() {
  const navigate = useNavigate()
  const [activeView, setActiveView] = useState('dashboard')
  const [userEmail, setUserEmail] = useState('')
  const [userName, setUserName] = useState('')
  const [subjects, setSubjects] = useState([])
  const [subjectsReady, setSubjectsReady] = useState(false)
  const [showSubjectModal, setShowSubjectModal] = useState(false)
  const [subjectForm, setSubjectForm] = useState({ name: '', description: '', useCustomSubject: false })
  const [creatingSubject, setCreatingSubject] = useState(false)
  const [deletingSubjectId, setDeletingSubjectId] = useState(null)
  const [error, setError] = useState('')
  const [successMsg, setSuccessMsg] = useState('')

  useEffect(() => {
    const init = async () => {
      const loggedIn = await authService.isLoggedIn()
      if (!loggedIn) { navigate('/teacher/login'); return }
      const user = await authService.getUser()
      setUserEmail(user?.email || '')
      const name = user?.user_metadata?.full_name || user?.user_metadata?.name || ''
      setUserName(name ? name.split(' ')[0] : '')
      await fetchSubjects()
    }
    init()
  }, [navigate])

  const fetchSubjects = async () => {
    try {
      setError('')
      const data = await subjectService.getSubjects()
      const withStats = await Promise.all(
        (data || []).map(async sub => {
          try {
            const students = await subjectService.getSubjectStudents(sub.id)
            const exams = await examService.getExams(sub.id)
            return { ...sub, students, exams }
          } catch { return { ...sub, students: [], exams: [] } }
        })
      )
      setSubjects(withStats)
    } catch {
      setSubjects([])
    } finally {
      setSubjectsReady(true)
    }
  }

  const handleCreateSubject = async (e) => {
    e.preventDefault()
    if (!subjectForm.name.trim()) return
    setCreatingSubject(true)
    setError('')
    try {
      const created = await subjectService.createSubject({
        name: subjectForm.name,
        description: subjectForm.description
      })
      setSubjectForm({ name: '', description: '', useCustomSubject: false })
      setShowSubjectModal(false)
      navigate(`/teacher/subject/${created.id}?enroll=1`)
    } catch (err) {
      setError(formatSupabaseError(err, 'Could not create subject'))
    } finally {
      setCreatingSubject(false)
    }
  }

  const handleDeleteSubject = async (sub, e) => {
    e.stopPropagation()
    if (!window.confirm(`Delete "${sub.name}"?\n\nThis action is permanent.`)) return
    setDeletingSubjectId(sub.id)
    setError('')
    try {
      await subjectService.deleteSubject(sub.id)
      setSubjects(prev => prev.filter(s => s.id !== sub.id))
      setSuccessMsg(`"${sub.name}" deleted.`)
      setTimeout(() => setSuccessMsg(''), 3000)
    } catch (err) {
      setError(formatSupabaseError(err, 'Could not delete subject'))
    } finally {
      setDeletingSubjectId(null)
    }
  }

  const uniqueStudentCount = (() => {
    const ids = new Set()
    subjects.forEach(sub => {
      if (Array.isArray(sub.students)) sub.students.forEach(st => ids.add(st.id))
    })
    return ids.size
  })()

  const [assignedStudentCount, setAssignedStudentCount] = useState(0)
  const [totalStudentCount, setTotalStudentCount] = useState(0)

  useEffect(() => {
    const loadStudentCounts = async () => {
      try {
        const assignedStudents = await subjectService.getTutorAssignedStudents()
        setAssignedStudentCount(assignedStudents.length)

        const map = new Map()
        assignedStudents.forEach(st => {
          if (!map.has(st.id)) map.set(st.id, st)
        })

        subjects.forEach(sub => {
          if (Array.isArray(sub.students)) {
            sub.students.forEach(st => {
              if (!map.has(st.id)) map.set(st.id, st)
            })
          }
        })

        setTotalStudentCount(map.size)
      } catch {
        setAssignedStudentCount(0)
        setTotalStudentCount(0)
      }
    }
    loadStudentCounts()
  }, [subjects])

  const totalAssessments = subjects.reduce((acc, curr) => acc + (curr.exams?.length || 0), 0)

  return (
    <div className="min-h-screen flex" style={{ background: '#f4f6fb' }}>
      <TeacherSidebar activeView={activeView} setActiveView={setActiveView} userName={userName} userEmail={userEmail} />

      <div className="flex-1 flex flex-col lg:pl-60 min-w-0">
        {/* Header */}
        <header className="h-16 bg-white border-b border-gray-200 px-6 flex items-center justify-between sticky top-0 z-10">
          <div className="flex items-center gap-3">
            <img src="/rbl-logo.jpeg" alt="TutorsSuite" className="h-8 w-8 rounded-lg object-cover" />
            <h1 className="text-lg font-bold" style={{ color: '#1a2744' }}>
              {activeView === 'dashboard' && (userName ? `Welcome, ${userName}` : 'Dashboard')}
              {activeView === 'assessments' && 'Assessments'}
              {activeView === 'students' && 'Students'}
            </h1>
          </div>
        </header>

        <main className="flex-1 p-6 max-w-6xl w-full mx-auto space-y-6 overflow-y-auto">
          {successMsg && (
            <div className="p-3 rounded-lg bg-green-50 text-green-700 text-xs flex justify-between items-center border border-green-200">
              <span>{successMsg}</span>
              <button onClick={() => setSuccessMsg('')} className="text-green-700 hover:text-green-900">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 flex gap-2 text-red-700 text-xs items-center">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span className="flex-1">{error}</span>
              <button onClick={() => setError('')}>
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {activeView === 'dashboard' && (
            <>
              {/* Stats */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <StatCard icon={BookOpen} label="Subjects" value={subjectsReady ? subjects.length : '—'} color="#1a2744" />
                <StatCard icon={Users} label="Students" value={subjectsReady ? totalStudentCount : '—'} color="#f97316" />
                <StatCard icon={ClipboardList} label="Assessments" value={subjectsReady ? totalAssessments : '—'} color="#1a2744" />
              </div>

              {/* Subjects Section */}
              <div>
                <div className="flex items-center justify-between mb-6 pb-4 border-b border-gray-200">
                  <h2 className="text-lg font-bold" style={{ color: '#1a2744' }}>Your Subjects</h2>
                  <button
                    onClick={() => setShowSubjectModal(true)}
                    className="flex items-center gap-2 px-3 py-2 rounded-lg text-white text-xs font-bold transition-all hover:opacity-90"
                    style={{ background: '#f97316' }}
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Subject
                  </button>
                </div>

                {!subjectsReady ? (
                  <div className="py-12 text-center">
                    <div className="w-5 h-5 border-2 border-gray-300 border-t-blue-500 rounded-full animate-spin mx-auto mb-2" />
                    <p className="text-xs text-gray-500">Loading…</p>
                  </div>
                ) : subjects.length === 0 ? (
                  <div className="py-12 text-center border border-dashed border-gray-200 rounded-lg bg-gray-50">
                    <BookOpen className="w-8 h-8 text-gray-300 mx-auto mb-2" />
                    <p className="text-xs font-bold text-gray-600">No subjects yet</p>
                    <p className="text-[10px] text-gray-500 mt-1 mb-3">Create your first subject to get started</p>
                    <button
                      onClick={() => setShowSubjectModal(true)}
                      className="px-3 py-1.5 rounded-lg text-xs font-bold text-white transition-all hover:opacity-90"
                      style={{ background: '#f97316' }}
                    >
                      Create Subject
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {subjects.map((sub, idx) => {
                      const grad = getSubjectGradient(idx)
                      return (
                        <div
                          key={sub.id}
                          onClick={() => navigate(`/teacher/subject/${sub.id}`)}
                          className="group relative overflow-hidden rounded-2xl p-6 cursor-pointer transition-all hover:shadow-xl hover:-translate-y-0.5 active:scale-[0.98]"
                          style={{ background: `linear-gradient(135deg, ${grad.from}, ${grad.to})` }}
                        >
                          {/* SVG geometry decoration */}
                          <svg className="absolute inset-0 w-full h-full" viewBox="0 0 300 140" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
                            <circle cx="240" cy="-10" r="90" fill="none" stroke="rgba(255,255,255,0.15)" strokeWidth="1.5"/>
                            <circle cx="240" cy="-10" r="60" fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="1"/>
                            <circle cx="240" cy="-10" r="130" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="1"/>
                            <line x1="0" y1="100" x2="180" y2="0" stroke="rgba(255,255,255,0.1)" strokeWidth="1"/>
                            <line x1="60" y1="140" x2="300" y2="30" stroke="rgba(255,255,255,0.08)" strokeWidth="1"/>
                          </svg>

                          {/* Delete button */}
                          <button
                            onClick={(e) => handleDeleteSubject(sub, e)}
                            disabled={deletingSubjectId === sub.id}
                            className="absolute top-3 right-3 z-10 p-1.5 rounded-lg bg-white/20 hover:bg-white/30 text-white transition-colors"
                            title="Delete"
                          >
                            {deletingSubjectId === sub.id ? (
                              <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                            ) : (
                              <Trash2 className="w-4 h-4" />
                            )}
                          </button>

                          {/* Dot grid */}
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

                          {/* Content */}
                          <div className="relative">
                            <h3 className="font-bold text-white text-base mb-1 drop-shadow-sm truncate">{sub.name}</h3>
                            {sub.description && (
                              <p className="text-xs text-white/70 line-clamp-1 mb-3">{sub.description}</p>
                            )}
                            <div className="flex items-center gap-4 mt-2">
                              <div>
                                <p className="text-lg font-bold text-white">{sub.students?.length || 0}</p>
                                <p className="text-[10px] text-white/70">Students</p>
                              </div>
                              <div>
                                <p className="text-lg font-bold text-white">{sub.exams?.length || 0}</p>
                                <p className="text-[10px] text-white/70">Assessments</p>
                              </div>
                            </div>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            </>
          )}

          {activeView === 'assessments' && <AssessmentsView subjects={subjects} />}
          {activeView === 'students' && <StudentsView subjects={subjects} />}
        </main>
      </div>

      {/* Subject Modal */}
      {showSubjectModal && (
        <div className="fixed inset-0 z-50 bg-black/30 flex items-center justify-center p-4">
          <form onSubmit={handleCreateSubject} className="bg-white rounded-lg shadow-xl max-w-sm w-full border border-gray-200">
            <div className="px-6 py-4 border-b border-gray-200 flex justify-between items-center">
              <h2 className="text-base font-bold" style={{ color: '#1a2744' }}>Create Subject</h2>
              <button
                type="button"
                onClick={() => { setShowSubjectModal(false); setSubjectForm({ name: '', description: '', useCustomSubject: false }) }}
                className="p-1 rounded hover:bg-gray-100 text-gray-400 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-bold text-gray-700 mb-2 uppercase">Subject Name</label>
                {!subjectForm.useCustomSubject ? (
                  <div className="relative">
                    <select
                      required
                      autoFocus
                      className="w-full px-3 py-2 rounded-lg border border-gray-300 focus:border-blue-500 focus:outline-none text-sm appearance-none cursor-pointer bg-white"
                      value={subjectForm.name}
                      onChange={e => setSubjectForm(f => ({ ...f, name: e.target.value }))}
                    >
                      <option value="">Select a subject...</option>
                      {PREDEFINED_SUBJECTS.map(subject => (
                        <option key={subject} value={subject}>{subject}</option>
                      ))}
                    </select>
                    <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
                  </div>
                ) : (
                  <input
                    required
                    autoFocus
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 focus:border-blue-500 focus:outline-none text-sm placeholder:text-gray-400"
                    placeholder="Enter custom subject name..."
                    value={subjectForm.name}
                    onChange={e => setSubjectForm(f => ({ ...f, name: e.target.value }))}
                  />
                )}
                <button
                  type="button"
                  onClick={() => setSubjectForm(f => ({ ...f, useCustomSubject: !f.useCustomSubject, name: '' }))}
                  className="mt-2 text-xs text-blue-600 hover:text-blue-800 font-semibold"
                >
                  {subjectForm.useCustomSubject ? '← Choose from predefined subjects' : 'Or create a custom subject →'}
                </button>
              </div>
              <div>
                <label className="block text-sm font-bold text-gray-700 mb-2 uppercase">Description <span className="font-normal text-gray-500">(optional)</span></label>
                <textarea
                  rows={3}
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 resize-none focus:border-blue-500 focus:outline-none text-sm placeholder:text-gray-400"
                  placeholder="Subject description…"
                  value={subjectForm.description}
                  onChange={e => setSubjectForm(f => ({ ...f, description: e.target.value }))}
                />
              </div>
              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowSubjectModal(false)}
                  className="flex-1 py-2 rounded-lg border border-gray-300 hover:bg-gray-50 text-gray-700 text-sm font-bold transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingSubject || !subjectForm.name.trim()}
                  className="flex-1 py-2 rounded-lg text-white text-sm font-bold transition-all hover:opacity-90 disabled:opacity-50"
                  style={{ background: '#f97316' }}
                >
                  {creatingSubject ? 'Creating…' : 'Create'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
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