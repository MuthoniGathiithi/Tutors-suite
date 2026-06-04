import React, { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Shield, Users, BookOpen, FileText, UserX, ToggleLeft, ToggleRight,
  AlertCircle, RefreshCw, GraduationCap, CheckCircle2,
  UserPlus, LogOut, Copy, Check, ChevronRight, X
} from 'lucide-react'
import { adminService, authService, supabase } from '../services/supabase'

const ALLOWED_ADMIN_EMAILS = ['gathiithijoyce74@gmail.com', 'reliabletuitions@gmail.com']

export default function AdminDashboard() {
  const navigate = useNavigate()
  const [loading, setLoading] = useState(true)
  const [authChecking, setAuthChecking] = useState(true)
  const [isLoggedIn, setIsLoggedIn] = useState(false)
  const [error, setError] = useState('')
  const [activeView, setActiveView] = useState('overview')
  const [overview, setOverview] = useState({ teachers: [], subjects: [], exams: [], students: [] })
  const [studentReports, setStudentReports] = useState([])
  const [enrollName, setEnrollName] = useState('')
  const [enrollLevel, setEnrollLevel] = useState('')
  const [enrollingStudent, setEnrollingStudent] = useState(false)
  const [enrollResult, setEnrollResult] = useState(null)
  const [copiedCode, setCopiedCode] = useState(false)
  const [requests, setRequests] = useState([])
  const [grantEmail, setGrantEmail] = useState('')
  const [updatingTutorId, setUpdatingTutorId] = useState(null)
  const [updatingRequestEmail, setUpdatingRequestEmail] = useState('')
  const [loggingOut, setLoggingOut] = useState(false)
  const [deletingStudentId, setDeletingStudentId] = useState(null)
  const [assigningStudentId, setAssigningStudentId] = useState(null)
  const [studentAssignments, setStudentAssignments] = useState({})
  const [successMsg, setSuccessMsg] = useState('')
  const [assignModalTutor, setAssignModalTutor] = useState(null)
  const [selectedStudentsForAssign, setSelectedStudentsForAssign] = useState([])
  const [assigningStudents, setAssigningStudents] = useState(false)

  useEffect(() => {
    const init = async () => {
      try {
        const sessionData = await supabase.auth.getSession()
        const session = sessionData?.data?.session
        const userEmail = session?.user?.email?.toLowerCase().trim() || ''
        if (!session) { setIsLoggedIn(false); setAuthChecking(false); setLoading(false); return }
        if (!ALLOWED_ADMIN_EMAILS.includes(userEmail)) {
          await supabase.auth.signOut().catch(() => {})
          setIsLoggedIn(false); setAuthChecking(false); setLoading(false); return
        }
        setIsLoggedIn(true); setAuthChecking(false)
        await loadData()
      } catch (err) {
        setError(err.message || 'Could not load admin dashboard.')
        setAuthChecking(false); setLoading(false)
      }
    }
    init()
  }, [])

  const loadData = async () => {
    setError('')
    try {
      const [data, reports, accessRequests] = await Promise.all([
        adminService.getOverview(),
        adminService.getStudentReports(),
        adminService.getAccessRequests()
      ])
      setOverview(data); setStudentReports(reports); setRequests(accessRequests)
    } catch (err) {
      setError(err.message || 'Could not load admin dashboard.')
    } finally {
      setLoading(false)
    }
  }

  const handleGoogleSignIn = async () => {
    setError('')
    try {
      await supabase.auth.signOut().catch(() => {})
      await authService.signInWithGoogle()
    } catch (err) { setError(err.message || 'Sign-in failed.') }
  }

  const handleLogout = async () => {
    setLoggingOut(true)
    try {
      await supabase.auth.signOut()
      setIsLoggedIn(false)
      setOverview({ teachers: [], subjects: [], exams: [], students: [] })
      setStudentReports([]); setRequests([])
    } catch (err) { setError(err.message || 'Could not log out.') }
    finally { setLoggingOut(false) }
  }

  const handleToggleAccess = async (tutor) => {
    setError(''); setUpdatingTutorId(tutor.user_id)
    try {
      const updated = await adminService.setTutorDashboardAccess(tutor.user_id, !(tutor.can_access_dashboard !== false))
      setOverview(prev => ({ ...prev, teachers: prev.teachers.map(t => t.user_id === tutor.user_id ? { ...t, ...updated } : t) }))
    } catch (err) { setError(err.message || 'Could not update tutor access.') }
    finally { setUpdatingTutorId(null) }
  }

  const handleRemoveTutor = async (tutor) => {
    if (!window.confirm(`Remove ${tutor.full_name || tutor.email} as a tutor?`)) return
    setError(''); setUpdatingTutorId(tutor.user_id)
    try {
      await adminService.removeTutor(tutor.user_id)
      setOverview(prev => ({ ...prev, teachers: prev.teachers.filter(t => t.user_id !== tutor.user_id) }))
    } catch (err) { setError(err.message || 'Could not remove tutor.') }
    finally { setUpdatingTutorId(null) }
  }

  const handleViewTutorDetails = (tutor) => navigate(`/admin/tutor/${tutor.user_id}`)

  const handleDeleteStudent = async (student) => {
    if (!window.confirm(`Delete student "${student.full_name}"?`)) return
    setError(''); setDeletingStudentId(student.id)
    try {
      await adminService.deleteStudent(student.id)
      const [data, reports] = await Promise.all([adminService.getOverview(), adminService.getStudentReports()])
      setOverview(data); setStudentReports(reports)
    } catch (err) { setError(err.message || 'Could not delete student.') }
    finally { setDeletingStudentId(null) }
  }

  const handleAssignStudent = async (studentId, tutorUserId) => {
    if (!tutorUserId) return
    setError(''); setAssigningStudentId(studentId)
    try {
      await adminService.assignStudentToTutor(studentId, tutorUserId)
      setStudentAssignments(prev => ({ ...prev, [studentId]: [...(prev[studentId] || []), tutorUserId] }))
      const [data, reports] = await Promise.all([adminService.getOverview(), adminService.getStudentReports()])
      setOverview(data); setStudentReports(reports)
    } catch (err) { setError(err.message || 'Could not assign student to tutor.') }
    finally { setAssigningStudentId(null) }
  }

  const handleUnassignStudent = async (studentId, tutorUserId) => {
    setError(''); setAssigningStudentId(studentId)
    try {
      await adminService.unassignStudentFromTutor(studentId, tutorUserId)
      setStudentAssignments(prev => ({ ...prev, [studentId]: (prev[studentId] || []).filter(id => id !== tutorUserId) }))
      const [data, reports] = await Promise.all([adminService.getOverview(), adminService.getStudentReports()])
      setOverview(data); setStudentReports(reports)
    } catch (err) { setError(err.message || 'Could not unassign student from tutor.') }
    finally { setAssigningStudentId(null) }
  }

  const handleAssignStudentsToTutor = async () => {
    if (!assignModalTutor || selectedStudentsForAssign.length === 0) return
    setError(''); setAssigningStudents(true)
    try {
      for (const studentId of selectedStudentsForAssign) {
        await adminService.assignStudentToTutor(studentId, assignModalTutor.user_id)
      }
      setSuccessMsg(`Assigned ${selectedStudentsForAssign.length} student(s) to ${assignModalTutor.full_name || assignModalTutor.email}`)
      setTimeout(() => setSuccessMsg(''), 3000)
      setAssignModalTutor(null)
      setSelectedStudentsForAssign([])
      const [data, reports] = await Promise.all([adminService.getOverview(), adminService.getStudentReports()])
      setOverview(data); setStudentReports(reports)
    } catch (err) { setError(err.message || 'Could not assign students to tutor.') }
    finally { setAssigningStudents(false) }
  }

  const { teachers, subjects, exams, students } = overview
  const studentAssignmentsData = overview.studentAssignments || []
  const assignments = exams.filter(e => e.assessment_type === 'assignment')
  const examsOnly = exams.filter(e => e.assessment_type !== 'assignment')
  const pendingRequests = requests.filter(r => r.status === 'pending').length

  useEffect(() => {
    const assignmentMap = {}
    studentAssignmentsData.forEach(sa => {
      if (!assignmentMap[sa.student_id]) assignmentMap[sa.student_id] = []
      assignmentMap[sa.student_id].push(sa.teacher_id)
    })
    setStudentAssignments(assignmentMap)
  }, [studentAssignmentsData])

  const statCards = [
    { label: 'Tutors',      value: teachers.length,    icon: Users,         color: '#1a2744' },
    { label: 'Subjects',    value: subjects.length,    icon: BookOpen,      color: '#f97316' },
    { label: 'Exams',       value: examsOnly.length,   icon: FileText,      color: '#1a2744' },
    { label: 'Assignments', value: assignments.length, icon: GraduationCap, color: '#f97316' },
    { label: 'Students',    value: students.length,    icon: Users,         color: '#1a2744' },
    { label: 'Requests',    value: pendingRequests,    icon: CheckCircle2,  color: pendingRequests > 0 ? '#f97316' : '#1a2744' },
  ]

  const approveByEmail = async (email) => {
    const normalized = String(email || '').trim().toLowerCase()
    if (!normalized) return
    setError(''); setUpdatingRequestEmail(normalized)
    try {
      await adminService.approveTutorRequestByEmail(normalized)
      setRequests(prev => prev.map(r => r.email === normalized ? { ...r, status: 'approved', updated_at: new Date().toISOString() } : r))
      setGrantEmail('')
      setSuccessMsg('Access granted successfully')
      setTimeout(() => setSuccessMsg(''), 3000)
    } catch (err) {
      // Handle specific error message for duplicate grants
      if (err.message === 'Email already granted') {
        setError('Email already granted')
      } else {
        setError(err.message || 'Could not grant access.')
      }
    }
    finally { setUpdatingRequestEmail('') }
  }

  async function doEnroll() {
    if (!enrollName.trim() || !enrollLevel.trim() || enrollingStudent) return
    setError(''); setEnrollResult(null); setEnrollingStudent(true)
    try {
      const result = await adminService.enrollStudent({ fullName: enrollName, level: enrollLevel })
      setEnrollResult(result); setEnrollName('')
      setEnrollLevel('')
      const [data, reports] = await Promise.all([adminService.getOverview(), adminService.getStudentReports()])
      setOverview(data); setStudentReports(reports)
    } catch (err) { setError(err.message || 'Could not enroll student.') }
    finally { setEnrollingStudent(false) }
  }

  // NOT LOGGED IN
  if (!authChecking && !isLoggedIn) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4" style={{ background: '#f4f6fb' }}>
        <div className="bg-white rounded-xl max-w-sm w-full p-8 text-center shadow-sm border border-gray-200">
          {/* Branding */}
          <div className="mb-6">
            <h1 className="text-2xl font-bold text-gray-900 tracking-tight">Reliable Tuition Centre</h1>
            <div className="flex justify-center mt-4 mb-2">
              <img src="/rbl-logo.jpeg" alt="Reliable Tuition Centre" className="h-16 w-16 rounded-lg object-cover" />
            </div>
            <p className="text-base text-gray-500 font-medium mt-2">Admin Portal</p>
          </div>
          <p className="text-sm text-gray-500 mb-5">Sign in with your authorized account</p>
          {error && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm flex gap-2 items-start">
              <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" /><span>{error}</span>
            </div>
          )}
          <button
            onClick={handleGoogleSignIn}
            className="w-full flex items-center justify-center gap-2 py-2 px-4 rounded-lg border border-gray-300 bg-white hover:bg-gray-50 text-gray-700 font-medium text-sm transition-colors mb-2"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"/>
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
            </svg>
            Continue with Google
          </button>
          <button onClick={() => navigate('/')} className="text-sm text-gray-400 hover:text-[#f97316] font-medium transition-colors">
            Return home
          </button>
        </div>
      </div>
    )
  }

  // ── Render helpers ─────────────────────────────────────────────────────────

  const SectionHeader = ({ title, count }) => (
    <div className="flex items-center justify-between mb-6 pb-4 border-b border-gray-200">
      <h2 className="text-lg font-bold text-[#1a2744]">{title}</h2>
      {count !== undefined && (
        <span className="text-sm font-semibold text-gray-500 bg-gray-100 rounded-full px-2.5 py-1">{count}</span>
      )}
    </div>
  )

  const renderRequests = () => (
    <div className="space-y-4">
      <div className="bg-gray-50 rounded-lg p-4 border border-gray-200">
        <h3 className="text-sm font-bold text-[#1a2744] mb-2 uppercase tracking-wide">Grant Direct Access</h3>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="email"
            value={grantEmail}
            onChange={e => setGrantEmail(e.target.value)}
            placeholder="teacher@example.com"
            className="flex-1 px-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:border-[#f97316] bg-white"
          />
          <button
            type="button"
            onClick={() => approveByEmail(grantEmail)}
            disabled={!grantEmail.trim() || updatingRequestEmail === grantEmail.trim().toLowerCase()}
            className="px-3 py-2 rounded-lg text-white text-sm font-bold transition-all disabled:opacity-50 shrink-0"
            style={{ background: '#f97316' }}
          >
            {updatingRequestEmail && updatingRequestEmail === grantEmail.trim().toLowerCase() ? 'Granting...' : 'Grant'}
          </button>
        </div>
      </div>

      {requests.length > 0 && (
        <div>
          <h3 className="text-sm font-bold text-[#1a2744] mb-2 uppercase tracking-wide">Requests ({requests.filter(r => r.status === 'pending').length})</h3>
          <div className="space-y-2">
            {requests.map((req) => {
              const pending = req.status === 'pending'
              const approving = updatingRequestEmail === req.email
              return (
                <div key={req.id} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg border border-gray-200">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-[#1a2744]">{req.name || 'Tutor Request'}</p>
                    <p className="text-sm text-gray-500 mt-0.5">{req.email}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className={`px-2 py-1 rounded text-sm font-bold uppercase {
                      req.status === 'approved' ? 'bg-green-100 text-green-700'
                      : req.status === 'rejected' ? 'bg-red-100 text-red-700'
                      : 'bg-orange-100 text-orange-700'
                    }`}>{req.status}</span>
                    {pending && (
                      <button
                        type="button"
                        onClick={() => approveByEmail(req.email)}
                        disabled={approving}
                        className="px-2 py-1 rounded text-white text-sm font-bold transition-all disabled:opacity-50"
                        style={{ background: '#f97316' }}
                      >
                        {approving ? '...' : 'OK'}
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )

  const renderTutors = () => (
    <div>
      {teachers.length === 0 ? (
        <p className="text-sm text-gray-500 py-6 text-center">No tutors yet</p>
      ) : (
        <div className="space-y-2">
          {teachers.map((t) => {
            const hasAccess = t.is_admin || t.can_access_dashboard !== false
            const assignedStudentCount = studentAssignmentsData.filter(sa => sa.teacher_id === t.user_id).length
            return (
              <div key={t.user_id} className="flex items-center justify-between gap-2 p-3 bg-gray-50 rounded-lg border border-gray-200">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-sm font-bold text-[#1a2744]">{t.full_name || t.email}</p>
                    {t.is_admin && <span className="px-1.5 py-0.5 rounded text-sm font-bold bg-orange-100 text-orange-700">Admin</span>}
                  </div>
                  <p className="text-sm text-gray-500 mt-0.5">{t.email}</p>
                  <p className="text-sm text-orange-600 mt-0.5">
                    Assigned Students: <span className="font-bold text-[#1a2744]">{assignedStudentCount}</span>
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={() => handleViewTutorDetails(t)}
                    className="w-7 h-7 rounded border border-gray-300 flex items-center justify-center text-gray-400 hover:text-[#1a2744] hover:border-[#1a2744] transition-colors"
                    title="View"
                  >
                    <ChevronRight className="w-3 h-3" />
                  </button>
                  <button
                    onClick={() => setAssignModalTutor(t)}
                    className="px-3 py-1.5 rounded border border-gray-300 text-sm font-semibold text-gray-400 hover:text-[#f97316] hover:border-[#f97316] transition-colors"
                  >
                    ASSIGN
                  </button>
                  {!t.is_admin && (
                    <>
                      <button
                        onClick={() => handleToggleAccess(t)}
                        disabled={updatingTutorId === t.user_id}
                        className={`w-7 h-7 rounded border flex items-center justify-center transition-colors disabled:opacity-50 ${
                          hasAccess ? 'border-green-300 bg-green-50 text-green-600' : 'border-gray-300 text-gray-400'
                        }`}
                        title={hasAccess ? 'Revoke' : 'Grant'}
                      >
                        {hasAccess ? <ToggleRight className="w-3 h-3" /> : <ToggleLeft className="w-3 h-3" />}
                      </button>
                      <button
                        onClick={() => handleRemoveTutor(t)}
                        disabled={updatingTutorId === t.user_id}
                        className="w-7 h-7 rounded border border-gray-300 flex items-center justify-center text-gray-400 hover:border-red-300 hover:bg-red-50 hover:text-red-500 transition-colors disabled:opacity-50"
                        title="Remove"
                      >
                        <UserX className="w-3 h-3" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )

  const renderSubjects = () => (
    <div>
      {!subjects || subjects.length === 0 ? (
        <p className="text-sm text-gray-500 py-6 text-center">No subjects yet</p>
      ) : (
        <div className="space-y-2">
          {subjects.map((s) => {
            const tutor = teachers?.find(t => t.user_id === s.teacher_id)
            const subjectExams = exams?.filter(e => e.subject_id === s.id) || []
            const enrolledStudents = studentAssignmentsData?.filter(sa => sa.subject_id === s.id).length || 0
            return (
              <div key={s.id} className="flex items-center justify-between gap-3 p-3 bg-gray-50 rounded-lg border border-gray-200">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-[#1a2744]">{s.name}</p>
                  <p className="text-sm text-gray-500 mt-0.5">Tutor: {tutor?.full_name || 'Unassigned'}</p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <div className="text-right">
                    <p className="text-sm font-bold text-[#1a2744]">{subjectExams.length}</p>
                    <p className="text-sm text-gray-500">Exams</p>
                  </div>
                  <div className="px-2.5 py-1.5 rounded bg-orange-100 border border-orange-200 min-w-[45px] text-center">
                    <p className="text-sm font-bold text-[#f97316]">{enrolledStudents}</p>
                    <p className="text-sm text-orange-600 font-bold">Students</p>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )

  const renderExamsList = (items) => (
    <div>
      {items.length === 0 ? (
        <p className="text-sm text-gray-500 py-6 text-center">No records found</p>
      ) : (
        <div className="space-y-2">
          {items.map((exam) => {
            const tutor = teachers?.find(t => t.user_id === exam.teacher_id)
            const hasEnded = exam.end_time && new Date(exam.end_time) < new Date()
            const status = exam.is_published ? (hasEnded ? 'Ended' : 'Live') : 'Draft'
            return (
              <div key={exam.id} className="flex items-center justify-between gap-2 p-3 bg-gray-50 rounded-lg border border-gray-200">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-[#1a2744]">{exam.title || 'Untitled'}</p>
                  <p className="text-sm text-gray-500 mt-0.5">{tutor?.full_name || 'Unknown'}</p>
                </div>
                <span className={`px-2 py-1 rounded text-sm font-bold uppercase shrink-0 ${
                  status === 'Live' ? 'bg-green-100 text-green-700'
                  : status === 'Ended' ? 'bg-gray-100 text-gray-600'
                  : 'bg-amber-100 text-amber-700'
                }`}>{status}</span>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )

  const renderStudents = () => (
    <div className="space-y-4">
      <div className="bg-gray-50 rounded-lg p-4 border border-gray-200">
        <h3 className="text-sm font-bold text-[#1a2744] mb-2 uppercase tracking-wide">Enroll New Student</h3>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            value={enrollName}
            onChange={e => setEnrollName(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && enrollName.trim() && enrollLevel.trim() && !enrollingStudent) doEnroll() }}
            placeholder="Full name"
            className="flex-1 px-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:border-[#f97316] bg-white"
          />
          <input
            value={enrollLevel}
            onChange={e => setEnrollLevel(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && enrollName.trim() && enrollLevel.trim() && !enrollingStudent) doEnroll() }}
            placeholder="Level (e.g. Grade 8)"
            className="w-36 px-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:border-[#f97316] bg-white"
          />
          <button
            type="button"
            disabled={!enrollName.trim() || !enrollLevel.trim() || enrollingStudent}
            onClick={doEnroll}
            className="px-3 py-2 rounded-lg text-white text-sm font-bold transition-all disabled:opacity-50 shrink-0 flex items-center gap-1.5"
            style={{ background: '#f97316' }}
          >
            <UserPlus className="w-3.5 h-3.5" />
            {enrollingStudent ? 'Enrolling...' : 'Enroll'}
          </button>
        </div>
      </div>

      {enrollResult && (
        <div className="p-3 rounded-lg border border-orange-200" style={{ background: '#fff7ed' }}>
          <p className="text-sm font-bold text-orange-700 mb-1">✓ Student Enrolled</p>
          <p className="text-sm font-bold text-[#1a2744] mb-2">{enrollResult.full_name}</p>
          <div className="flex items-center gap-2">
            <span className="text-xx font-mono font-bold bg-white border border-orange-300 text-[#1a2744] px-2.5 py-1 rounded">
              {enrollResult.admission_number}
            </span>
            {enrollResult.level && (
              <span className="text-xx font-bold bg-white border border-gray-200 text-gray-700 px-2.5 py-1 rounded">
                Level: {enrollResult.level}
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(enrollResult.admission_number).catch(() => {})
                setCopiedCode(true)
                setTimeout(() => setCopiedCode(false), 2000)
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-sm font-bold bg-white border border-orange-300 text-orange-700 hover:bg-orange-50 transition-colors"
            >
              {copiedCode ? <Check className="w-2.5 h-2.5" /> : <Copy className="w-2.5 h-2.5" />}
              {copiedCode ? 'Copied' : 'Copy'}
            </button>
          </div>
        </div>
      )}

      {students.length === 0 ? (
        <p className="text-sm text-gray-500 py-6 text-center">No students yet</p>
      ) : (
        <div className="space-y-2">
          {(studentReports.length ? studentReports : students).map((st) => {
            const assignedTutorIds = studentAssignments[st.id] || []
            const assignedTutors = teachers.filter(t => assignedTutorIds.includes(t.user_id))
            const availableTutors = teachers.filter(t => t.can_access_dashboard !== false && t.is_active !== false && !assignedTutorIds.includes(t.user_id))
            return (
              <div key={st.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 bg-gray-50 rounded-lg border border-gray-200">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold text-[#1a2744]">{st.full_name || 'Student'}</p>
                  <div className="text-sm text-gray-500 mt-1.5 flex items-center gap-2">
                    <span className="font-mono bg-white px-2 py-0.5 rounded border border-gray-100">{st.admission_number || '—'}</span>
                    {st.level && <span className="px-2 py-0.5 rounded bg-gray-100 text-gray-700">Level: {st.level}</span>}
                  </div>
                  {assignedTutors.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-1.5">
                      {assignedTutors.map(t => (
                        <span key={t.user_id} className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-sm font-bold text-orange-700 bg-orange-100 border border-orange-200">
                          {t.full_name || t.email}
                            <button onClick={() => handleUnassignStudent(st.id, t.user_id)} disabled={assigningStudentId === st.id} className="hover:text-orange-900 disabled:opacity-50">
                            <X className="w-2.5 h-2.5" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {availableTutors.length > 0 && (
                    <select
                      value=""
                      onChange={(e) => handleAssignStudent(st.id, e.target.value)}
                      disabled={assigningStudentId === st.id}
                      className="px-2 py-1.5 rounded border border-gray-300 text-sm font-medium bg-white focus:outline-none focus:border-[#f97316] disabled:opacity-50"
                    >
                      <option value="">{assignedTutors.length === 0 ? 'Assign' : '+ Add'}</option>
                      {availableTutors.map(t => (
                        <option key={t.user_id} value={t.user_id}>{t.full_name || t.email}</option>
                      ))}
                    </select>
                  )}
                  <button
                    onClick={() => navigate(`/admin/student/${st.id}`)}
                    className="px-2 py-1.5 rounded border border-orange-300 bg-white text-orange-700 text-sm font-bold hover:bg-orange-50 transition-colors"
                  >
                    View
                  </button>
                  <button
                    onClick={() => handleDeleteStudent(st)}
                    disabled={deletingStudentId === st.id}
                    className="w-7 h-7 rounded border border-gray-300 flex items-center justify-center text-gray-400 hover:border-red-300 hover:bg-red-50 hover:text-red-500 transition-colors disabled:opacity-50"
                  >
                    {deletingStudentId === st.id ? <RefreshCw className="w-4 h-4 animate-spin" /> : <UserX className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )

  const tabs = [
    { id: 'overview', label: 'Overview' },
    { id: 'requests', label: 'Requests', badge: pendingRequests > 0 ? pendingRequests : null },
    { id: 'tutors', label: 'Tutors' },
    { id: 'subjects', label: 'Subjects' },
    { id: 'exams', label: 'Exams' },
    { id: 'assignments', label: 'Assignments' },
    { id: 'students', label: 'Students' },
  ]

  // MAIN LAYOUT
  return (
    <div className="min-h-screen flex flex-col" style={{ background: '#f4f6fb' }}>
      {/* Header */}
      <header className="bg-white border-b border-gray-200 sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <img src="/rbl-logo.jpeg" alt="TutorsSuite" className="h-8 w-8 rounded object-cover" />
            <div>
              <p className="text-base font-bold text-[#1a2744] leading-none">Admin Dashboard</p>
              <p className="text-sm text-gray-500">TutorsSuite Portal</p>
            </div>
          </div>
          <button
            onClick={handleLogout}
            disabled={loggingOut}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-base font-bold text-red-600 hover:bg-red-50 transition-colors"
          >
            {loggingOut ? <RefreshCw className="w-3 h-3 animate-spin" /> : <LogOut className="w-3 h-3" />}
            Sign Out
          </button>
        </div>
      </header>

      {/* Page Header */}
      <div style={{ background: '#1a2744' }}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5">
          <h1 className="text-2xl font-bold text-white">Dashboard</h1>
          <p className="text-base text-gray-300 mt-0.5">Manage tutors, students, subjects and assessments</p>
        </div>
      </div>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-5 space-y-4">
        {error && (
          <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-3 flex items-start gap-3 text-base font-medium text-red-800">
            <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" /><p>{error}</p>
          </div>
        )}
        {successMsg && (
          <div className="bg-green-50 border border-green-200 rounded-lg px-4 py-3 flex items-center justify-between gap-3 text-base font-medium text-green-800">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /><p>{successMsg}</p>
            </div>
            <button onClick={() => setSuccessMsg('')} className="text-green-700 hover:text-green-900">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {loading ? (
          <div className="flex flex-col items-center justify-center py-16">
            <div className="w-8 h-8 border-3 border-orange-100 border-t-[#f97316] rounded-full animate-spin mb-3" />
            <p className="text-base font-medium text-gray-400">Loading dashboard...</p>
          </div>
        ) : (
          <>
            {/* Stat Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {statCards.map((c, idx) => {
                const Icon = c.icon
                return (
                  <div
                    key={idx}
                    className="bg-white rounded-lg p-4 flex flex-col gap-2 border border-gray-200 hover:border-gray-300 transition-colors"
                  >
                    <div className="w-8 h-8 rounded flex items-center justify-center" style={{ background: c.color === '#f97316' ? '#fff7ed' : '#f0f4f9' }}>
                      <Icon className="w-4 h-4" style={{ color: c.color }} />
                    </div>
                    <div>
                      <p className="text-2xl font-bold" style={{ color: c.color }}>{c.value}</p>
                      <p className="text-base font-medium text-gray-500 uppercase tracking-wide mt-0.5">{c.label}</p>
                    </div>
                  </div>
                )
              })}
            </div>

            {/* Tab Navigation */}
            <div className="flex gap-1 overflow-x-auto pb-1">
              {tabs.map(tab => (
                <button
                  key={tab.id}
                  onClick={() => setActiveView(tab.id)}
                  className="px-3 py-2 rounded-lg text-base font-bold transition-colors shrink-0 flex items-center gap-1.5 whitespace-nowrap border"
                  style={activeView === tab.id
                    ? { background: '#1a2744', color: 'white', borderColor: '#1a2744' }
                    : { background: 'white', color: '#6b7280', borderColor: '#e5e7eb' }
                  }
                >
                  {tab.label}
                  {tab.badge && (
                    <span className="w-4 h-4 rounded-full text-xs font-bold flex items-center justify-center" style={{ background: '#f97316', color: 'white' }}>
                      {tab.badge}
                    </span>
                  )}
                </button>
              ))}
            </div>

            {/* Main Content Panel */}
            <div className="bg-white rounded-xl p-6 border border-gray-200">
              {activeView === 'overview' && (
                <div className="space-y-8">
                  <div>
                    <h2 className="text-lg font-bold text-[#1a2744] mb-4">Access Requests</h2>
                    {renderRequests()}
                  </div>
                  <div className="border-t border-gray-200 pt-6">
                    <h2 className="text-lg font-bold text-[#1a2744] mb-4">Tutors</h2>
                    {renderTutors()}
                  </div>
                </div>
              )}
              {activeView === 'requests' && (
                <div>
                  <h2 className="text-lg font-bold text-[#1a2744] mb-4">Access Requests</h2>
                  {renderRequests()}
                </div>
              )}
              {activeView === 'tutors' && (
                <div>
                  <h2 className="text-lg font-bold text-[#1a2744] mb-4">Tutors ({teachers.length})</h2>
                  {renderTutors()}
                </div>
              )}
              {activeView === 'subjects' && (
                <div>
                  <h2 className="text-lg font-bold text-[#1a2744] mb-4">Subjects ({subjects.length})</h2>
                  {renderSubjects()}
                </div>
              )}
              {activeView === 'exams' && (
                <div>
                  <h2 className="text-lg font-bold text-[#1a2744] mb-4">Exams ({examsOnly.length})</h2>
                  {renderExamsList(examsOnly)}
                </div>
              )}
              {activeView === 'assignments' && (
                <div>
                  <h2 className="text-lg font-bold text-[#1a2744] mb-4">Tasks ({assignments.length})</h2>
                  {renderExamsList(assignments)}
                </div>
              )}
              {activeView === 'students' && (
                <div>
                  <h2 className="text-lg font-bold text-[#1a2744] mb-4">Students ({students.length})</h2>
                  {renderStudents()}
                </div>
              )}
            </div>
          </>
        )}
      </main>

      {/* Assign Students Modal */}
      {assignModalTutor && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full max-h-[90vh] overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between p-4 border-b border-gray-200">
              <h3 className="font-bold text-lg text-gray-800">Assign Students to {assignModalTutor.full_name || assignModalTutor.email}</h3>
              <button
                onClick={() => { setAssignModalTutor(null); setSelectedStudentsForAssign([]) }}
                className="p-2 rounded-full hover:bg-gray-100 text-gray-400 hover:text-gray-600 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto max-h-[calc(90vh-140px)]">
              <div className="space-y-2">
                {students.length === 0 ? (
                  <p className="text-sm text-gray-500 text-center py-4">No students available</p>
                ) : (
                  students.map((student) => {
                    const isAssigned = studentAssignments[student.id]?.includes(assignModalTutor.user_id)
                    const isSelected = selectedStudentsForAssign.includes(student.id)
                    return (
                      <label key={student.id} className="flex items-center gap-3 p-3 rounded-lg border border-gray-200 hover:bg-gray-50 cursor-pointer transition-colors">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          disabled={isAssigned || assigningStudents}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedStudentsForAssign(prev => [...prev, student.id])
                            } else {
                              setSelectedStudentsForAssign(prev => prev.filter(id => id !== student.id))
                            }
                          }}
                          className="w-4 h-4 rounded border-gray-300 text-[#f97316] focus:ring-[#f97316] disabled:opacity-50"
                        />
                        <div className="flex-1">
                          <p className="text-sm font-semibold text-gray-900">{student.full_name}</p>
                          <p className="text-sm text-gray-500">{student.admission_number} • {student.level || 'No level'}</p>
                        </div>
                        {isAssigned && (
                          <span className="text-sm font-semibold text-green-600 bg-green-50 px-2 py-1 rounded">Already assigned</span>
                        )}
                      </label>
                    )
                  })
                )}
              </div>
            </div>
            <div className="p-4 border-t border-gray-200 flex justify-end gap-2">
              <button
                onClick={() => { setAssignModalTutor(null); setSelectedStudentsForAssign([]) }}
                disabled={assigningStudents}
                className="px-4 py-2 rounded-lg text-sm font-semibold text-gray-700 border border-gray-300 hover:bg-gray-50 disabled:opacity-50 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleAssignStudentsToTutor}
                disabled={selectedStudentsForAssign.length === 0 || assigningStudents}
                className="px-4 py-2 rounded-lg text-sm font-semibold text-white bg-[#f97316] hover:bg-orange-600 disabled:opacity-50 transition-colors"
              >
                {assigningStudents ? 'Assigning...' : `Assign ${selectedStudentsForAssign.length} Student(s)`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}