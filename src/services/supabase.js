import { createClient } from '@supabase/supabase-js'
import { parseServerDate } from '../utils/helpers'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || 'https://your-project.supabase.co'
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY || 'your-anon-key'

export const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true
  }
})

// Allowed admin emails for the whole system
const ALLOWED_ADMIN_EMAILS = ['gathiithijoyce74@gmail.com', 'reliabletuitions@gmail.com']

export function formatSupabaseError(err, fallback = 'Request failed') {
  if (!err) return fallback
  if (typeof err === 'string') return err
  const parts = [err.message, err.details, err.hint].filter(Boolean)
  const msg = parts.join(' — ') || fallback
  if (err.code === '42501') {
    return `${msg} (Row Level Security: run supabase/schema.sql in SQL Editor, then log in again.)`
  }
  return err.code ? `${msg} [${err.code}]` : msg
}

async function ensureTeacherSession() {
  const { data, error } = await supabase.auth.getSession()
  if (error) throw error
  const userId = data.session?.user?.id
  if (!userId) {
    throw new Error(
      'You are not signed in. Open Teacher Login, sign in with Google, then try publishing again.'
    )
  }
  return { session: data.session, userId }
}

async function ensureAdminSession() {
  const { userId } = await ensureTeacherSession()
  const { data: profile, error } = await supabase
    .from('teacher_profiles')
    .select('user_id, email, full_name, is_admin, can_access_dashboard, is_active')
    .eq('user_id', userId)
    .maybeSingle()

  if (error) {
    const msg = (error.message || '').toLowerCase()
    if (msg.includes('does not exist') || msg.includes('relation') || error.code === '42P01') {
      throw new Error(
        'Admin dashboard is not fully configured. Run the latest Supabase migrations for teacher_profiles to enable admin features.'
      )
    }
    throw error
  }

  const email = normalizeEmail(profile?.email)

  // If profile exists but is_admin is not set, update it for the admin email
  if (ALLOWED_ADMIN_EMAILS.includes(email) && !profile?.is_admin) {
    await supabase
      .from('teacher_profiles')
      .update({ is_admin: true, can_access_dashboard: true, is_active: true, updated_at: new Date().toISOString() })
      .eq('user_id', userId)
    profile.is_admin = true
    profile.can_access_dashboard = true
    profile.is_active = true
  }

  if (!ALLOWED_ADMIN_EMAILS.includes(email) || !profile?.is_admin) {
    throw new Error('You do not have admin access for this dashboard.')
  }

  return { userId, profile }
}

function throwIfError(error, context) {
  if (error) {
    const e = new Error(formatSupabaseError(error, context))
    e.code = error.code
    throw e
  }
}

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase()
}

function generateAdmissionCode() {
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
  const randomLetter = () => letters[Math.floor(Math.random() * letters.length)]
  const randomNumber = () => Math.floor(Math.random() * 10)
  
  // Generate 2 random letters and 2 random numbers
  const code = `${randomLetter()}${randomLetter()}${randomNumber()}${randomNumber()}`
  return code
}

function buildStudentPerformanceSummary(attemptRows = [], examRows = []) {
  const examMap = new Map((examRows || []).map(e => [idKey(e.id), e]))
  const completed = (attemptRows || []).filter(a => a.is_submitted || a.submitted_at)
  const examCompleted = completed.filter(a => (examMap.get(idKey(a.exam_id))?.assessment_type || 'exam') !== 'assignment')
  const assignmentCompleted = completed.filter(a => (examMap.get(idKey(a.exam_id))?.assessment_type || 'exam') === 'assignment')

  const totalScore = completed.reduce((sum, a) => {
    const marks = (a.marks_awarded && typeof a.marks_awarded === 'object')
      ? Object.values(a.marks_awarded).reduce((s, n) => s + (Number(n) || 0), 0)
      : 0
    return sum + marks
  }, 0)

  return {
    exams_completed: examCompleted.length,
    assignments_completed: assignmentCompleted.length,
    total_completed: completed.length,
    total_score: totalScore,
    overall_summary: completed.length === 0
      ? 'No completed assessments yet.'
      : `Completed ${completed.length} assessments with ${totalScore} total points.`
  }
}

function normalizeAttempt(row) {
  const submitted =
    row.submitted_at ||
    (row.is_submitted ? row.start_time || row.started_at : null)
  return {
    ...row,
    started_at: row.started_at || row.start_time,
    submitted_at: submitted,
    isActive: !submitted && !row.is_completed
  }
}

function idKey(id) {
  return id == null ? '' : String(id)
}

function normalizeAnswerText(value) {
  if (value == null) return ''
  if (typeof value === 'string') return value.trim()
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (typeof value === 'object') {
    if (value.text != null) return String(value.text).trim()
    if (value.selected != null) return String(value.selected).trim()
    if (value.answer != null) return String(value.answer).trim()
    try { return JSON.stringify(value) } catch { return '' }
  }
  return String(value).trim()
}

function extractAnswerText(row) {
  if (!row) return ''
  const raw =
    row.answer_text ??
    row.answer ??
    row.response ??
    row.selected_option ??
    row.selected_answer ??
    row.value
  return normalizeAnswerText(raw)
}

function parseAnswersSnapshot(attempt) {
  let raw = attempt?.answers_snapshot
  if (raw == null) return null
  if (typeof raw === 'string') {
    try { raw = JSON.parse(raw) } catch { return null }
  }
  if (typeof raw !== 'object' || Array.isArray(raw)) return null
  return raw
}

function buildAnswerLookup(answerRows, snapshotRaw, allQuestions) {
  const lookup = new Map()

  for (const row of answerRows || []) {
    const key = idKey(row.question_id)
    const text = extractAnswerText(row)
    if (key && text) lookup.set(key, text)
  }

  const snap = typeof snapshotRaw === 'object' && snapshotRaw !== null && !Array.isArray(snapshotRaw)
    ? snapshotRaw
    : null

  const byId = snap?.byQuestionId ?? snap?.byId ?? (
    snap && !snap.byOrder && !snap.byQuestionId && !snap.byId ? snap : null
  )
  if (byId && typeof byId === 'object') {
    for (const [k, v] of Object.entries(byId)) {
      const key = idKey(k)
      const text = normalizeAnswerText(v)
      if (key && text) lookup.set(key, text)
    }
  }

  const byOrder = snap?.byOrder
  if (byOrder && typeof byOrder === 'object' && allQuestions?.length) {
    const sorted = [...allQuestions].sort((a, b) => (a.order_number ?? 0) - (b.order_number ?? 0))
    sorted.forEach((q, i) => {
      const key = idKey(q.id)
      if (!key || lookup.has(key)) return
      const text = normalizeAnswerText(byOrder[String(i + 1)] ?? byOrder[i + 1])
      if (text) lookup.set(key, text)
    })
  }

  if (allQuestions?.length && answerRows?.length) {
    const matched = [...allQuestions].filter(q => lookup.has(idKey(q.id))).length
    if (matched === 0 && answerRows.length === allQuestions.length) {
      const sortedQ = [...allQuestions].sort((a, b) => (a.order_number ?? 0) - (b.order_number ?? 0))
      const sortedA = [...answerRows].sort(
        (a, b) => new Date(a.answered_at || 0) - new Date(b.answered_at || 0)
      )
      sortedQ.forEach((q, i) => {
        const text = extractAnswerText(sortedA[i])
        if (text) lookup.set(idKey(q.id), text)
      })
    }
  }

  return lookup
}

export function buildAnswersSnapshot(answersObj, questions = []) {
  const byQuestionId = {}
  const byOrder = {}
  const sorted = [...questions].sort((a, b) => (a.order_number ?? 0) - (b.order_number ?? 0))

  sorted.forEach((q, i) => {
    const val = answersObj[q.id]
    if (val == null || String(val).trim() === '') return
    const text = String(val)
    byQuestionId[idKey(q.id)] = text
    byOrder[String(i + 1)] = text
  })

  for (const [k, v] of Object.entries(answersObj || {})) {
    if (v == null || String(v).trim() === '') continue
    const key = idKey(k)
    if (key && !byQuestionId[key]) byQuestionId[key] = String(v)
  }

  return { byQuestionId, byOrder }
}

function sanitizeMarksForDb(marks) {
  if (!marks || typeof marks !== 'object' || Array.isArray(marks)) return {}
  const out = {}
  for (const [key, value] of Object.entries(marks)) {
    if (value === '' || value == null) continue
    const n = Number(value)
    if (!Number.isNaN(n)) out[idKey(key)] = n
  }
  return out
}

async function resolveStudentId(fullName) {
  const name = fullName?.trim()
  if (!name) throw new Error('Student name is required.')

  const { data: existing } = await supabase
    .from('students')
    .select('id, portal_token')
    .eq('full_name', name)
    .maybeSingle()

  if (existing?.id) return { studentId: existing.id, portalToken: existing.portal_token }

  const { data: created, error } = await supabase
    .from('students')
    .insert({
      full_name: name,
      portal_token: (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`).toString()
    })
    .select('id, portal_token')
    .single()

  throwIfError(error, 'Could not register student')
  return { studentId: created.id, portalToken: created.portal_token }
}

export const authService = {
  async loginTeacher(email, password) {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) throw error
    localStorage.setItem('teacher_id', data.user.id)
    localStorage.setItem('teacher_email', data.user.email)
    return { success: true, data }
  },

  async sendMagicLink(email) {
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: `${window.location.origin}/auth/callback` }
    })
    if (error) throw new Error(formatSupabaseError(error, 'Failed to send sign-in link'))
    return true
  },

  // ── PATCHED: always sign out first, then force Google account picker ──────
  async signInWithGoogle() {
    // Clear any existing Supabase session so no stale token is inherited
    await supabase.auth.signOut().catch(() => {})
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
        // Force Google to always show the account chooser — no silent reuse
        queryParams: { prompt: 'select_account' }
      }
    })
    if (error) throw new Error(formatSupabaseError(error, 'Google sign-in failed'))
  },

  async handleCallback() {
    const params = new URLSearchParams(window.location.search)
    const code = params.get('code')

    if (code) {
      const { error } = await supabase.auth.exchangeCodeForSession(code)
      if (error) throw new Error(formatSupabaseError(error, 'Could not complete Google sign-in'))
    }

    let session = null
    let lastError = null
    for (let attempt = 0; attempt < 5; attempt++) {
      await new Promise(resolve => setTimeout(resolve, 300))
      const { data, error } = await supabase.auth.getSession()
      if (error) { lastError = error; continue }
      session = data?.session
      if (!session?.user?.id) continue

      const userId = session.user.id
      const rawEmail = session.user.email || ''
      const email = normalizeEmail(rawEmail)
      const fullName = session.user.user_metadata?.full_name || session.user.user_metadata?.name || null

      if (!email) {
        await supabase.auth.signOut()
        throw new Error('Email not granted access.')
      }

      if (ALLOWED_ADMIN_EMAILS.includes(email)) {
        // First, try to update existing profile to ensure admin status
        const { error: updateError } = await supabase
          .from('teacher_profiles')
          .update({ 
            is_admin: true, 
            can_access_dashboard: true, 
            is_active: true, 
            updated_at: new Date().toISOString() 
          })
          .eq('user_id', userId)
        
        // If update fails (profile doesn't exist), do upsert
        if (updateError) {
          await supabase.from('teacher_profiles').upsert(
            {
              user_id: userId,
              email,
              full_name: fullName,
              is_admin: true,
              can_access_dashboard: true,
              is_active: true,
              updated_at: new Date().toISOString()
            },
            { onConflict: 'user_id' }
          )
        }
        return { role: 'admin' }
      }

      const { data: approvedRequest, error: reqErr } = await supabase
        .from('tutor_access_requests')
        .select('id, status')
        .eq('email', email)
        .eq('status', 'approved')
        .order('updated_at', { ascending: false })
        .limit(1)
        .maybeSingle()

      if (reqErr) {
        await supabase.auth.signOut()
        throw new Error('Email not granted access.')
      }

      if (!approvedRequest) {
        await supabase.auth.signOut()
        throw new Error('Email not granted access.')
      }

      // Check if tutor has dashboard access
      const { data: profile, error: profileErr } = await supabase
        .from('teacher_profiles')
        .select('can_access_dashboard, is_active')
        .eq('user_id', userId)
        .maybeSingle()

      if (profileErr) {
        await supabase.auth.signOut()
        throw new Error('Email not granted access.')
      }

      if (profile && (profile.can_access_dashboard === false || profile.is_active === false)) {
        await supabase.auth.signOut()
        throw new Error('Email not granted access.')
      }

      await supabase.from('teacher_profiles').upsert(
        {
          user_id: userId,
          email,
          full_name: fullName,
          is_admin: false,
          can_access_dashboard: true,
          is_active: true,
          updated_at: new Date().toISOString()
        },
        { onConflict: 'user_id' }
      )
      return { role: 'tutor' }
    }

    if (lastError) throw lastError
    throw new Error('Sign-in did not finish. Close your browser completely, reopen it, and try again.')
  },

  async logout() {
    await supabase.auth.signOut()
    localStorage.removeItem('teacher_id')
    localStorage.removeItem('teacher_email')
    localStorage.removeItem('teacher_role')
  },

  async isLoggedIn() {
    const { data } = await supabase.auth.getSession()
    return !!data.session
  },

  async getUser() {
    const { data } = await supabase.auth.getUser()
    return data?.user || null
  },

  async hasDashboardAccess() {
    const { data, error } = await supabase.auth.getSession()
    if (error) return false
    const userId = data.session?.user?.id
    const email = normalizeEmail(data.session?.user?.email || '')
    if (!userId) return false

    const { data: profile, error: profileError } = await supabase
      .from('teacher_profiles')
      .select('is_admin, can_access_dashboard, is_active')
      .eq('user_id', userId)
      .maybeSingle()

    if (profileError) return false

    if (profile?.is_admin) {
      return ALLOWED_ADMIN_EMAILS.includes(email)
    }

    if (profile && profile.is_active === false) return false
    if (!email) return false
    const { data: approved, error: reqError } = await supabase
      .from('tutor_access_requests')
      .select('id')
      .eq('email', email)
      .eq('status', 'approved')
      .limit(1)
      .maybeSingle()
    if (reqError) return false
    if (!approved) return false

    if (profile && profile.can_access_dashboard === false) return false
    return true
  }
}

export const adminService = {
  async getOverview() {
    await ensureAdminSession()

    const [
      { data: teachers, error: teachersError },
      { data: subjects, error: subjectsError },
      { data: exams, error: examsError },
      { data: students, error: studentsError },
      { data: assignments, error: assignmentsError }
    ] = await Promise.all([
      supabase
        .from('teacher_profiles')
        .select('user_id, email, full_name, is_admin, can_access_dashboard, is_active, created_at, updated_at')
        .order('created_at', { ascending: false }),
      supabase
        .from('subjects')
        .select('id, name, description, teacher_id, created_at')
        .order('created_at', { ascending: false }),
      supabase
        .from('exams')
        .select('id, title, assessment_type, subject_id, teacher_id, is_published, start_time, end_time, created_at')
        .eq('is_published', true)
        .order('created_at', { ascending: false }),
      supabase
        .from('students')
        .select('id, full_name, admission_number, portal_token, level, created_at')
        .order('created_at', { ascending: false }),
      supabase
        .from('student_teacher_assignments')
        .select('student_id, teacher_id, assigned_at')
    ])

    throwIfError(teachersError, 'Could not load tutors')
    throwIfError(subjectsError, 'Could not load subjects')
    throwIfError(examsError, 'Could not load exams')
    throwIfError(studentsError, 'Could not load students')
    throwIfError(assignmentsError, 'Could not load student assignments')

    return {
      teachers: teachers || [],
      subjects: subjects || [],
      exams: exams || [],
      students: students || [],
      studentAssignments: assignments || []
    }
  },

  async enrollStudent({ fullName, level }) {
    await ensureAdminSession()
    const clean = String(fullName || '').trim()
    const cleanLevel = String(level || '').trim()
    if (!clean) throw new Error('Student name is required.')

    const { data: existing } = await supabase
      .from('students')
      .select('id, full_name, admission_number, portal_token, level')
      .eq('full_name', clean)
      .maybeSingle()

    const newToken = () =>
      (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`).toString()

    if (existing?.id) {
      if (!existing.portal_token) {
        await supabase
          .from('students')
          .update({ portal_token: newToken() })
          .eq('id', existing.id)
      }
      // Update level if provided and different
      if (cleanLevel && existing.level !== cleanLevel) {
        await supabase
          .from('students')
          .update({ level: cleanLevel })
          .eq('id', existing.id)
      }
      if (existing.admission_number) return { ...existing, level: existing.level || cleanLevel }

      let retries = 5
      while (retries-- > 0) {
        const code = generateAdmissionCode()
        const { data, error } = await supabase
          .from('students')
          .update({ admission_number: code, level: cleanLevel || existing.level })
          .eq('id', existing.id)
          .select('id, full_name, admission_number, portal_token, level')
          .maybeSingle()
        if (!error) return data
      }
      throw new Error('Could not generate a unique admission code. Please try again.')
    }

    let retries = 5
    while (retries-- > 0) {
      const code = generateAdmissionCode()
      const { data, error } = await supabase
        .from('students')
        .insert([{ full_name: clean, admission_number: code, portal_token: newToken(), level: cleanLevel }])
        .select('id, full_name, admission_number, portal_token, level')
        .maybeSingle()
      if (!error) return data
      if (error.code !== '23505') throw error
    }
    throw new Error('Could not enroll student. Please try again.')
  },

  async assignStudentToTutor(studentId, tutorUserId) {
    await ensureAdminSession()
    const { error } = await supabase
      .from('student_teacher_assignments')
      .upsert([{ student_id: studentId, teacher_id: tutorUserId }], { onConflict: 'student_id,teacher_id' })
    throwIfError(error, 'Could not assign student to tutor')
    return true
  },

  async unassignStudentFromTutor(studentId, tutorUserId) {
    await ensureAdminSession()
    const { error } = await supabase
      .from('student_teacher_assignments')
      .delete()
      .eq('student_id', studentId)
      .eq('teacher_id', tutorUserId)
    throwIfError(error, 'Could not unassign student from tutor')
  },

  async getStudentReports() {
    await ensureAdminSession()
      const [{ data: students, error: studentsErr }, { data: attempts, error: attemptsErr }, { data: exams, error: examsErr }] = await Promise.all([
        supabase.from('students').select('id, full_name, admission_number, level').order('full_name', { ascending: true }),
      supabase.from('student_exam_attempts').select('id, exam_id, student_id, submitted_at, is_submitted, marks_awarded'),
      supabase.from('exams').select('id, title, assessment_type')
    ])
    throwIfError(studentsErr, 'Could not load students for reports')
    throwIfError(attemptsErr, 'Could not load attempts for reports')
    throwIfError(examsErr, 'Could not load assessments for reports')

    const grouped = new Map()
    ;(attempts || []).forEach(a => {
      const key = idKey(a.student_id)
      if (!grouped.has(key)) grouped.set(key, [])
      grouped.get(key).push(a)
    })
    return (students || []).map(st => ({
      ...st,
      report: buildStudentPerformanceSummary(grouped.get(idKey(st.id)) || [], exams || [])
    }))
  },

  async deleteStudent(studentId) {
    await ensureAdminSession()
    // Delete student exam attempts first
    const { error: attemptsError } = await supabase
      .from('student_exam_attempts')
      .delete()
      .eq('student_id', studentId)
    throwIfError(attemptsError, 'Could not delete student exam attempts')

    // Delete student subject assignments
    const { error: assignmentsError } = await supabase
      .from('subject_students')
      .delete()
      .eq('student_id', studentId)
    throwIfError(assignmentsError, 'Could not delete student subject assignments')

    // Delete student teacher assignments
    const { error: teacherAssignmentsError } = await supabase
      .from('student_teacher_assignments')
      .delete()
      .eq('student_id', studentId)
    throwIfError(teacherAssignmentsError, 'Could not delete student teacher assignments')

    // Delete the student record
    const { error: studentError } = await supabase
      .from('students')
      .delete()
      .eq('id', studentId)
    throwIfError(studentError, 'Could not delete student')

    return true
  },

  async getAccessRequests() {
    await ensureAdminSession()
    const { data, error } = await supabase
      .from('tutor_access_requests')
      .select('id, name, email, status, created_at, updated_at')
      .order('created_at', { ascending: false })
    throwIfError(error, 'Could not load access requests')
    return data || []
  },

  async approveTutorRequestByEmail(email) {
    await ensureAdminSession()
    const normalized = normalizeEmail(email)
    if (!normalized) throw new Error('Email is required.')

    // Check if email is already granted access (approved status)
    const { data: existingApproved, error: approvedErr } = await supabase
      .from('tutor_access_requests')
      .select('id, status')
      .eq('email', normalized)
      .eq('status', 'approved')
      .maybeSingle()
    throwIfError(approvedErr, 'Could not check existing access')

    if (existingApproved?.id) {
      throw new Error('Email already granted')
    }

    const { data: existingRequest, error: findErr } = await supabase
      .from('tutor_access_requests')
      .select('id')
      .eq('email', normalized)
      .maybeSingle()
    throwIfError(findErr, 'Could not find access request')

    if (existingRequest?.id) {
      const { error: requestUpdateErr } = await supabase
        .from('tutor_access_requests')
        .update({ status: 'approved', updated_at: new Date().toISOString() })
        .eq('id', existingRequest.id)
      throwIfError(requestUpdateErr, 'Could not approve request')
    } else {
      const { error: requestInsertErr } = await supabase
        .from('tutor_access_requests')
        .insert([{
          name: null,
          email: normalized,
          status: 'approved',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        }])
      throwIfError(requestInsertErr, 'Could not create approval entry')
    }

    const { data: profile, error: profileFindErr } = await supabase
      .from('teacher_profiles')
      .select('user_id')
      .eq('email', normalized)
      .maybeSingle()
    
    if (profile?.user_id) {
      const { error: profileUpdateErr } = await supabase
        .from('teacher_profiles')
        .update({ can_access_dashboard: true, is_active: true, updated_at: new Date().toISOString() })
        .eq('user_id', profile.user_id)
      throwIfError(profileUpdateErr, 'Could not update tutor profile')
    }

    return true
  },

  async setTutorDashboardAccess(userId, canAccess) {
    await ensureAdminSession()
    const { data, error } = await supabase
      .from('teacher_profiles')
      .update({ can_access_dashboard: !!canAccess, updated_at: new Date().toISOString() })
      .eq('user_id', userId)
      .select('user_id, email, full_name, is_admin, can_access_dashboard, is_active')
      .maybeSingle()
    throwIfError(error, 'Could not update tutor access')
    return data
  },

  async removeTutor(userId) {
    await ensureAdminSession()
    const { data: profile, error: profileErr } = await supabase
      .from('teacher_profiles')
      .select('email')
      .eq('user_id', userId)
      .maybeSingle()
    throwIfError(profileErr, 'Could not load tutor profile')

    const tutorEmail = normalizeEmail(profile?.email || '')

    const { error: examsDeleteErr } = await supabase
      .from('exams')
      .delete()
      .eq('teacher_id', userId)
    throwIfError(examsDeleteErr, 'Could not delete tutor exams')

    const { error: subjectsDeleteErr } = await supabase
      .from('subjects')
      .delete()
      .eq('teacher_id', userId)
    throwIfError(subjectsDeleteErr, 'Could not delete tutor subjects')

    const { error: profileDeleteErr } = await supabase
      .from('teacher_profiles')
      .delete()
      .eq('user_id', userId)
    throwIfError(profileDeleteErr, 'Could not delete tutor profile')

    if (tutorEmail) {
      const { error: requestDeleteErr } = await supabase
        .from('tutor_access_requests')
        .delete()
        .eq('email', tutorEmail)
      throwIfError(requestDeleteErr, 'Could not delete tutor access request')
    }
  }
}

export const tutorAccessService = {
  async requestTutorAccess({ name, email }) {
    const trimmedName = String(name || '').trim()
    const normalizedEmail = normalizeEmail(email)

    if (!trimmedName) throw new Error('Name is required.')
    if (!normalizedEmail) throw new Error('Email is required.')

    const payload = {
      name: trimmedName,
      email: normalizedEmail,
      status: 'pending',
      updated_at: new Date().toISOString()
    }

    const { data: existing, error: findErr } = await supabase
      .from('tutor_access_requests')
      .select('id, status')
      .eq('email', normalizedEmail)
      .maybeSingle()
    throwIfError(findErr, 'Could not check existing request')

    if (existing?.id) {
      if (existing.status === 'approved') {
        return { alreadyApproved: true }
      }
      // If request is still pending, block new request
      if (existing.status === 'pending') {
        throw new Error('Waiting for admin')
      }
      const { error: updateErr } = await supabase
        .from('tutor_access_requests')
        .update(payload)
        .eq('id', existing.id)
      throwIfError(updateErr, 'Could not update request')
      return { alreadyApproved: false }
    }

    const { error } = await supabase
      .from('tutor_access_requests')
      .insert([{ ...payload, created_at: new Date().toISOString() }])
    throwIfError(error, 'Could not submit access request')
    return { alreadyApproved: false }
  }
}

export const tutorService = {
  async getAssignedStudentsWithReports() {
    const { userId } = await ensureTeacherSession()
    const [{ data: links, error: linksErr }, { data: attempts, error: attemptsErr }, { data: exams, error: examsErr }] = await Promise.all([
      supabase.from('student_teacher_assignments').select('student_id, students(id, full_name, admission_number)').eq('teacher_id', userId),
      supabase.from('student_exam_attempts').select('id, exam_id, student_id, submitted_at, is_submitted, marks_awarded'),
      supabase.from('exams').select('id, title, assessment_type')
    ])
    throwIfError(linksErr, 'Could not load assigned students')
    throwIfError(attemptsErr, 'Could not load attempts')
    throwIfError(examsErr, 'Could not load exams')

    const students = (links || []).map(l => l.students).filter(Boolean)
    const grouped = new Map()
    ;(attempts || []).forEach(a => {
      const key = idKey(a.student_id)
      if (!grouped.has(key)) grouped.set(key, [])
      grouped.get(key).push(a)
    })

    return students.map(st => ({
      ...st,
      report: buildStudentPerformanceSummary(grouped.get(idKey(st.id)) || [], exams || [])
    }))
  }
}

export const monitoringService = {
  async logEvent(attemptId, eventType, description, severity = 'warning') {
    const { data, error } = await supabase
      .from('monitoring_logs')
      .insert([{ attempt_id: attemptId, event_type: eventType, description, severity, timestamp: new Date().toISOString() }])
      .select()
    if (error) throw error
    return data
  },

  async getViolationLogs(attemptId) {
    const { data, error } = await supabase
      .from('monitoring_logs')
      .select('*')
      .eq('attempt_id', attemptId)
      .order('timestamp', { ascending: false })
    if (error) throw error
    return data || []
  },

  getMonitoringLogs(attemptId) { return this.getViolationLogs(attemptId) },

  async getActiveExamSessions(examId) {
    const { data, error } = await supabase
      .from('student_exam_attempts')
      .select('*, students(id, full_name)')
      .eq('exam_id', examId)
      .order('start_time', { ascending: false })

    if (error) throw error

    return (data || []).map(row => {
      const attempt = normalizeAttempt(row)
      return {
        ...attempt,
        attemptId: attempt.id,
        studentName: attempt.students?.full_name || attempt.student_name || 'Anonymous Student',
        student: attempt.students || { full_name: attempt.student_name || 'Anonymous Student' }
      }
    })
  },

  getActiveSessions(examId) { return this.getActiveExamSessions(examId) }
}

const EXAM_WRITE_FIELDS = [
  'title', 'subject', 'subject_id', 'description', 'duration_minutes', 'total_marks', 'passing_marks',
  'start_time', 'end_time', 'is_published', 'strict_monitoring', 'require_fullscreen',
  'teacher_id', 'assessment_type', 'monitoring_enabled', 'is_optional_duration',
  'parsed_questions_json', 'doc_html', 'allow_late_submissions'
]

const EXAM_OPTIONAL_FIELDS = [
  'strict_monitoring', 'require_fullscreen', 'total_marks', 'passing_marks',
  'assessment_type', 'monitoring_enabled', 'is_optional_duration', 'parsed_questions_json',
  'doc_html'
]

function pickExamPayload(raw = {}, extra = {}) {
  const merged = { ...raw, ...extra }
  const row = {}
  for (const key of EXAM_WRITE_FIELDS) {
    if (merged[key] !== undefined) row[key] = merged[key]
  }
  return row
}

export const subjectService = {
  async getSubjects() {
    const { userId } = await ensureTeacherSession()
    const { data, error } = await supabase
      .from('subjects')
      .select('*')
      .eq('teacher_id', userId)
      .order('name', { ascending: true })
    if (error) throw error
    return data || []
  },

  async getSubjectById(id) {
    const { userId } = await ensureTeacherSession()
    const { data, error } = await supabase
      .from('subjects')
      .select('*')
      .eq('id', id)
      .eq('teacher_id', userId)
      .maybeSingle()
    if (error) throw error
    if (!data) throw new Error('Subject not found.')
    return data
  },

  async createSubject({ name, description, studentIds }) {
    const { userId } = await ensureTeacherSession()
    const { data, error } = await supabase
      .from('subjects')
      .insert([{ name: name.trim(), description: description?.trim() || null, teacher_id: userId }])
      .select('*')
      .single()
    throwIfError(error, 'Could not create subject')
    
    // If studentIds provided, enroll them in the subject
    if (studentIds && studentIds.length > 0) {
      const enrollments = studentIds.map(studentId => ({
        subject_id: data.id,
        student_id: studentId
      }))
      const { error: enrollError } = await supabase
        .from('subject_students')
        .insert(enrollments)
      throwIfError(enrollError, 'Could not enroll students in subject')
    }
    
    return data
  },

  async updateSubject(id, { name, description }) {
    const { userId } = await ensureTeacherSession()
    const { data, error } = await supabase
      .from('subjects')
      .update({ name: name?.trim(), description: description?.trim() || null })
      .eq('id', id)
      .eq('teacher_id', userId)
      .select('*')
      .single()
    throwIfError(error, 'Could not update subject')
    return data
  },

  async deleteSubject(id) {
    const { userId } = await ensureTeacherSession()
    const { error } = await supabase.from('subjects').delete().eq('id', id).eq('teacher_id', userId)
    if (error) throw error
    return true
  },

  async getSubjectStudents(subjectId) {
    await this.getSubjectById(subjectId)
    const { data, error } = await supabase
      .from('subject_students')
      .select('enrolled_at, students(id, full_name, admission_number, portal_token)')
      .eq('subject_id', subjectId)
      .order('enrolled_at', { ascending: false })
    if (error) throw error
    return (data || []).map(row => ({ enrolled_at: row.enrolled_at, ...row.students }))
  },

  async getTutorAssignedStudents() {
    const { userId } = await ensureTeacherSession()
    const { data, error } = await supabase
      .from('student_teacher_assignments')
      .select('assigned_at, students(id, full_name, admission_number, portal_token)')
      .eq('teacher_id', userId)
      .order('assigned_at', { ascending: false })
    if (error) throw error
    return (data || []).map(row => ({ assigned_at: row.assigned_at, ...row.students }))
  },

  async enrollStudent(subjectId, { full_name, admission_number }) {
    await this.getSubjectById(subjectId)
    const name = full_name?.trim()
    if (!name) throw new Error('Student name is required.')

    let studentId, portalToken

    let query = supabase.from('students').select('id, portal_token').eq('full_name', name)
    if (admission_number?.trim()) query = query.eq('admission_number', admission_number.trim())
    const { data: existing } = await query.maybeSingle()

    if (existing?.id) {
      studentId = existing.id
      portalToken = existing.portal_token

      if (!portalToken) {
        portalToken = (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`).toString()
        await supabase.from('students').update({ portal_token: portalToken }).eq('id', studentId)
      }
    } else {
      portalToken = (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`).toString()
      const { data: created, error: createErr } = await supabase
        .from('students')
        .insert({
          full_name: name,
          admission_number: admission_number?.trim() || null,
          portal_token: portalToken
        })
        .select('id, portal_token')
        .single()
      throwIfError(createErr, 'Could not create student')
      studentId = created.id
      portalToken = created.portal_token
    }

    const { error: enrollErr } = await supabase
      .from('subject_students')
      .upsert({ subject_id: subjectId, student_id: studentId }, { onConflict: 'subject_id,student_id' })
    throwIfError(enrollErr, 'Could not enroll student')

    return { studentId, portalToken }
  },

  async removeStudent(subjectId, studentId) {
    await this.getSubjectById(subjectId)
    const { error } = await supabase
      .from('subject_students')
      .delete()
      .eq('subject_id', subjectId)
      .eq('student_id', studentId)
    if (error) throw error
    return true
  },

  async getSubjectStats(subjectId) {
    const [students, exams] = await Promise.all([
      supabase.from('subject_students').select('student_id', { count: 'exact', head: true }).eq('subject_id', subjectId),
      supabase.from('exams').select('id', { count: 'exact', head: true }).eq('subject_id', subjectId)
    ])
    return { studentCount: students.count ?? 0, assessmentCount: exams.count ?? 0 }
  },

  async isStudentEnrolled(studentId, examId) {
    const { data: exam } = await supabase
      .from('exams')
      .select('subject_id')
      .eq('id', examId)
      .maybeSingle()

    if (!exam?.subject_id) return true

    const { data } = await supabase
      .from('subject_students')
      .select('student_id')
      .eq('subject_id', exam.subject_id)
      .eq('student_id', studentId)
      .maybeSingle()

    return !!data
  },

  async updateClassLink(subjectId, classLink) {
    await this.getSubjectById(subjectId)
    const { data, error } = await supabase
      .from('subjects')
      .update({ class_link: classLink?.trim() || null })
      .eq('id', subjectId)
      .select('*')
      .single()
    throwIfError(error, 'Could not update class link')
    return data
  },

  async getNotes(subjectId) {
    await this.getSubjectById(subjectId)
    const { data, error } = await supabase
      .from('subject_notes')
      .select('*')
      .eq('subject_id', subjectId)
      .order('created_at', { ascending: false })
    if (error) throw error
    return data || []
  },

  async createNote(subjectId, { title, content, file_url, file_name }) {
    const { userId } = await ensureTeacherSession()
    await this.getSubjectById(subjectId)
    const { data, error } = await supabase
      .from('subject_notes')
      .insert([{
        subject_id: subjectId,
        teacher_id: userId,
        title: title.trim(),
        content: content.trim(),
        file_url: file_url || null,
        file_name: file_name || null
      }])
      .select('*')
      .single()
    throwIfError(error, 'Could not create note')
    return data
  },

  async updateNote(noteId, { title, content, file_url, file_name }) {
    const { userId } = await ensureTeacherSession()
    const { data, error } = await supabase
      .from('subject_notes')
      .update({
        title: title.trim(),
        content: content.trim(),
        file_url: file_url !== undefined ? file_url : undefined,
        file_name: file_name !== undefined ? file_name : undefined,
        updated_at: new Date().toISOString()
      })
      .eq('id', noteId)
      .eq('teacher_id', userId)
      .select('*')
      .single()
    throwIfError(error, 'Could not update note')
    return data
  },

  async deleteNote(noteId) {
    const { userId } = await ensureTeacherSession()
    const { error } = await supabase
      .from('subject_notes')
      .delete()
      .eq('id', noteId)
      .eq('teacher_id', userId)
    if (error) throw error
    return true
  }
}

export const examService = {
  async getExams(subjectId = null) {
    const { userId } = await ensureTeacherSession()
    let query = supabase.from('exams').select('*').eq('teacher_id', userId).order('created_at', { ascending: false })
    if (subjectId) query = query.eq('subject_id', subjectId)
    const { data, error } = await query
    if (error) throw error
    return data
  },

  async getExamById(id) {
    const [examResult, questionsResult] = await Promise.all([
      supabase.from('exams').select('*').eq('id', id).single(),
      supabase.from('questions').select('marks').eq('exam_id', id)
    ])
    if (examResult.error) throw examResult.error
    const total_marks = (questionsResult.data || []).reduce((sum, q) => sum + (Number(q.marks) || 0), 0)
    return { ...examResult.data, total_marks: total_marks || null }
  },

  getExamDetails(id) { return this.getExamById(id) },

  async createExam(payload) {
    const { userId } = await ensureTeacherSession()
    const accessCode = Math.random().toString(36).substring(2, 10).toUpperCase()
    let row = { ...pickExamPayload(payload), teacher_id: userId, access_code: accessCode }

    let result = await supabase.from('exams').insert([row]).select('*')

    if (result.error?.message?.match(/column.*does not exist|schema cache/i)) {
      const minimal = { ...row }
      for (const key of EXAM_OPTIONAL_FIELDS) delete minimal[key]
      result = await supabase.from('exams').insert([minimal]).select('*')
    }

    throwIfError(result.error, 'Could not create exam')
    const data = Array.isArray(result.data) ? result.data[0] : result.data
    if (!data?.id) throw new Error('Exam insert succeeded but no row was returned. Run schema.sql and sign in again.')
    return data
  },

  async updateExam(id, payload) {
    const { userId } = await ensureTeacherSession()
    let row = { ...pickExamPayload(payload), teacher_id: userId }
    let result = await supabase.from('exams').update(row).eq('id', id).select('*')

    if (result.error?.message?.match(/column.*does not exist|schema cache/i)) {
      const minimal = { ...row }
      for (const key of EXAM_OPTIONAL_FIELDS) delete minimal[key]
      result = await supabase.from('exams').update(minimal).eq('id', id).select('*')
    }

    throwIfError(result.error, 'Could not update exam')
    const data = Array.isArray(result.data) ? result.data[0] : result.data
    if (!data?.id) throw new Error('Exam update did not return a row.')
    return data
  },

  async deleteExam(id) {
    const { userId } = await ensureTeacherSession()
    const { error } = await supabase.from('exams').delete().eq('id', id).eq('teacher_id', userId)
    if (error) throw error
    return true
  }
}

export const questionService = {
  async getQuestions(examId) {
    const { data, error } = await supabase
      .from('questions')
      .select('*')
      .eq('exam_id', examId)
      .order('order_number', { ascending: true })
    if (error) throw error

    return (data || []).map(q => {
      let options = q.options
      if (typeof options === 'string') {
        try { options = JSON.parse(options) } catch { options = [] }
      }
      return { ...q, options: Array.isArray(options) ? options : [] }
    })
  },

  async addQuestion(examId, payload) {
    const row = { ...payload, exam_id: examId, options: payload.options != null ? payload.options : null }
    const { data, error } = await supabase.from('questions').insert([row]).select('*')
    throwIfError(error, 'Could not save question')
    const saved = Array.isArray(data) ? data[0] : data
    if (!saved?.id) throw new Error('Question insert did not return a row. Check RLS on questions table.')
    return saved
  },

  async updateQuestion(id, payload) {
    const row = { ...payload, options: payload.options != null ? payload.options : null }
    const { data, error } = await supabase.from('questions').update(row).eq('id', id).select('*')
    throwIfError(error, 'Could not update question')
    const saved = Array.isArray(data) ? data[0] : data
    if (!saved?.id) throw new Error('Question update did not return a row.')
    return saved
  },

  async deleteQuestion(id) {
    const { error } = await supabase.from('questions').delete().eq('id', id)
    if (error) throw error
    return true
  },

  async uploadQuestionImage(fileOrBlob) {
    try {
      const ext = fileOrBlob.name ? fileOrBlob.name.split('.').pop() : 'png'
      const path = `${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`
      const { data, error } = await supabase.storage
        .from('question-images')
        .upload(path, fileOrBlob, { upsert: false, contentType: fileOrBlob.type || 'image/png' })

      if (!error) {
        const { data: urlData } = supabase.storage.from('question-images').getPublicUrl(data.path)
        return urlData.publicUrl
      }

      const isBucketError =
        error.message?.includes('Bucket not found') || error.message?.includes('bucket') ||
        error.statusCode === 404 || error.statusCode === 403 || error.statusCode === 400
      if (!isBucketError) {
        console.error('Image upload error:', error)
        throw error
      }
      console.warn('Storage bucket not configured, falling back to dataURL')
    } catch (err) {
      const msg = err?.message || ''
      const isBucketError = msg.includes('Bucket not found') || msg.includes('bucket') || msg.includes('storage')
      if (!isBucketError) {
        console.error('Image upload error:', err)
        throw err
      }
      console.warn('Storage bucket not configured, falling back to dataURL')
    }

    return new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => {
        const dataUrl = reader.result
        if (dataUrl && dataUrl.startsWith('data:')) {
          resolve(dataUrl)
        } else {
          reject(new Error('Invalid data URL generated'))
        }
      }
      reader.onerror = () => reject(new Error('Could not read image file.'))
      reader.readAsDataURL(fileOrBlob)
    })
  }
}

export const resultsService = {
  async getExamSubmissions(examId) { return this.getSubmissions(examId) },

  async getSubmissions(examId) {
    const { data, error } = await supabase
      .from('student_exam_attempts')
      .select('*')
      .eq('exam_id', examId)
      .or('is_submitted.eq.true,is_completed.eq.true,submitted_at.not.is.null')
      .order('start_time', { ascending: false })

    if (error) throw error
    return await this._enrichSubmissions(data || [])
  },

  async getSubmissionById(attemptId) {
    const { data, error } = await supabase
      .from('student_exam_attempts')
      .select('*')
      .eq('id', attemptId)
      .maybeSingle()
    if (error) throw error
    if (!data) throw new Error('Submission not found.')
    const [enriched] = await this._enrichSubmissions([data])
    return enriched
  },

  async _enrichSubmissions(attempts) {
    return Promise.all(
      attempts.map(async attempt => {
        const examId = attempt.exam_id

        const { data: savedAnswers, error: answersError } = await supabase
          .from('student_answers')
          .select('*')
          .eq('attempt_id', attempt.id)
        if (answersError) throw answersError

        const answerRows = savedAnswers || []
        const answerQuestionIds = [...new Set(answerRows.map(a => a.question_id).filter(Boolean))]

        const { data: allQuestions, error: questionsError } = await supabase
          .from('questions')
          .select('id, question_text, marks, question_type, order_number, image_url')
          .eq('exam_id', examId)
          .order('order_number', { ascending: true })
        if (questionsError) throw questionsError

        let linkedQuestions = {}
        if (answerQuestionIds.length > 0) {
          const { data: linked, error: linkedError } = await supabase
            .from('questions')
            .select('id, question_text, marks, question_type, order_number, image_url')
            .in('id', answerQuestionIds)
          if (linkedError) throw linkedError
          ;(linked || []).forEach(q => { linkedQuestions[idKey(q.id)] = q })
        }

        const snapshot = parseAnswersSnapshot(attempt)
        const lookup = buildAnswerLookup(answerRows, snapshot, allQuestions || [])

        const answersMap = {}
        answerRows.forEach(a => {
          const key = idKey(a.question_id)
          if (!key) return
          const existing = answersMap[key]
          if (!existing || new Date(a.answered_at || 0) >= new Date(existing.answered_at || 0)) {
            answersMap[key] = a
          }
        })

        const examQuestionIds = new Set((allQuestions || []).map(q => idKey(q.id)))

        const normalised = (allQuestions || []).map(q => {
          const key = idKey(q.id)
          const saved = answersMap[key]
          const text = lookup.get(key) || ''
          return {
            question_id: q.id,
            question_text: q.question_text || '(No question text)',
            question_type: q.question_type || 'short_answer',
            max_marks: Number(q.marks) || 0,
            order_number: q.order_number ?? 0,
            image_url: q.image_url || null,
            student_answer: text,
            answered_at: saved?.answered_at
          }
        })

        answerRows.forEach((a, idx) => {
          const key = idKey(a.question_id)
          const text = lookup.get(key) || extractAnswerText(a)
          if (!text || examQuestionIds.has(key)) return
          const q = linkedQuestions[key] || {}
          normalised.push({
            question_id: a.question_id,
            question_text: q.question_text || '(Previous version of question)',
            question_type: q.question_type || 'short_answer',
            max_marks: Number(q.marks) || 0,
            order_number: q.order_number ?? (1000 + idx),
            image_url: q.image_url || null,
            student_answer: text,
            answered_at: a.answered_at
          })
        })

        normalised.sort((a, b) => a.order_number - b.order_number)

        const rawMarks = attempt.marks_awarded
        const rawComments = attempt.question_comments
        const rawDrawings = attempt.question_drawings
        const marks_awarded = (rawMarks && typeof rawMarks === 'object' && !Array.isArray(rawMarks))
          ? sanitizeMarksForDb(rawMarks) : {}
        const question_comments = (rawComments && typeof rawComments === 'object' && !Array.isArray(rawComments))
          ? rawComments : {}
        const question_drawings = (rawDrawings && typeof rawDrawings === 'object' && !Array.isArray(rawDrawings))
          ? rawDrawings : {}

        let studentName = attempt.student_name
        if (!studentName && attempt.student_id) {
          const { data: studentRow } = await supabase
            .from('students')
            .select('full_name')
            .eq('id', attempt.student_id)
            .maybeSingle()
          studentName = studentRow?.full_name
        }

        return {
          ...normalizeAttempt(attempt),
          student: { full_name: studentName || 'Student', id: attempt.student_id },
          answers: normalised,
          marks_awarded,
          question_comments,
          question_drawings
        }
      })
    )
  },

  async saveSubmissionMarks(attemptId, markData) {
    await ensureTeacherSession()
    const basePayload = {
      marks_awarded: sanitizeMarksForDb(markData.marks_awarded),
      graded_at: markData.graded_at || new Date().toISOString()
    }

    let result = await supabase
      .from('student_exam_attempts')
      .update({ 
        ...basePayload, 
        question_comments: markData.question_comments ?? null, 
        grading_notes: markData.grading_notes ?? null,
        question_drawings: markData.question_drawings ?? null
      })
      .eq('id', attemptId)
      .select('id, marks_awarded, graded_at, question_drawings')

    if (result.error?.message?.match(/column.*does not exist|schema cache/i)) {
      // If question_drawings column doesn't exist, try without it
      result = await supabase
        .from('student_exam_attempts')
        .update({ ...basePayload, question_comments: markData.question_comments ?? null, grading_notes: markData.grading_notes ?? null })
        .eq('id', attemptId)
        .select('id, marks_awarded, graded_at')
    }

    throwIfError(result.error, 'Could not save marks')
    const row = Array.isArray(result.data) ? result.data[0] : result.data
    if (!row?.id) throw new Error('Marks were not saved. Run schema.sql in Supabase, then sign in again.')
    return row
  },

  async releaseResults(attemptId) {
    await ensureTeacherSession()
    const { error } = await supabase
      .from('student_exam_attempts')
      .update({ results_released: true })
      .eq('id', attemptId)
    if (error) throw error
  },

  async revokeResults(attemptId) {
    await ensureTeacherSession()
    const { error } = await supabase
      .from('student_exam_attempts')
      .update({ results_released: false })
      .eq('id', attemptId)
    if (error) throw error
  }
}

export const studentService = {
  async getStudentByToken(token) {
    const { data, error } = await supabase
      .from('students')
      .select('*')
      .eq('portal_token', token)
      .maybeSingle()
    if (error) throw error
    if (!data) throw new Error('Invalid portal token.')
    return data
  },

  async accessPortalByCode(admissionCode) {
    const code = String(admissionCode || '').trim().toUpperCase()
    if (!code) throw new Error('Admission code is required.')

    const { data, error } = await supabase
      .from('students')
      .select('portal_token, full_name, id')
      .eq('admission_number', code)
      .maybeSingle()
    if (error) throw error
    if (!data?.portal_token) throw new Error('Invalid admission code.')
    return data
  },

  async getAnswers(attemptId) {
    const { data, error } = await supabase
      .from('student_answers')
      .select('question_id, answer_text')
      .eq('attempt_id', attemptId)
    if (error) throw error
    if (data?.length) return data

    const { data: attempt } = await supabase
      .from('student_exam_attempts')
      .select('answers_snapshot')
      .eq('id', attemptId)
      .maybeSingle()

    const snap = parseAnswersSnapshot(attempt)
    const byId = snap?.byQuestionId ?? snap?.byId
    if (!byId) return []
    return Object.entries(byId).map(([question_id, answer_text]) => ({ question_id, answer_text }))
  },

  async saveAnswer(attemptId, questionId, answerText) {
    if (!attemptId || !questionId) throw new Error('Cannot save answer: missing attempt or question id.')
    const text = answerText == null ? '' : String(answerText)
    const answeredAt = new Date().toISOString()

    const { data: existing, error: findError } = await supabase
      .from('student_answers')
      .select('id')
      .eq('attempt_id', attemptId)
      .eq('question_id', questionId)
      .maybeSingle()
    if (findError) throw findError

    if (existing?.id) {
      const { error } = await supabase
        .from('student_answers')
        .update({ answer_text: text, answered_at: answeredAt })
        .eq('id', existing.id)
      if (error) throw error
      return { id: existing.id, attempt_id: attemptId, question_id: questionId, answer_text: text }
    }

    const { data, error } = await supabase
      .from('student_answers')
      .insert({ attempt_id: attemptId, question_id: questionId, answer_text: text, answered_at: answeredAt })
      .select('id, attempt_id, question_id, answer_text')
    if (error) throw error
    return Array.isArray(data) ? data[0] : data
  },

  async saveAllAnswers(attemptId, answersObj, questions = []) {
    const entries = Object.entries(answersObj || {}).filter(([qId]) => qId && qId !== 'undefined')
    for (const [qId, answer] of entries) {
      await this.saveAnswer(attemptId, qId, answer)
    }
    return buildAnswersSnapshot(answersObj, questions)
  },

  submitAnswer(attemptId, questionId, answerText) {
    return this.saveAnswer(attemptId, questionId, answerText)
  },

  async submitExam(attemptId, submittedAt, studentName, answersSnapshot, feedback) {
    const payload = {
      is_submitted: true,
      is_completed: true,
      submitted_at: submittedAt || new Date().toISOString()
    }
    if (studentName) payload.student_name = studentName
    if (answersSnapshot) payload.answers_snapshot = answersSnapshot
    if (feedback) payload.exam_feedback = feedback

    let result = await supabase.from('student_exam_attempts').update(payload).eq('id', attemptId).select()

    if (result.error?.message?.match(/answers_snapshot|does not exist|schema cache/i)) {
      const { answers_snapshot, ...fallback } = payload
      result = await supabase.from('student_exam_attempts').update(fallback).eq('id', attemptId).select()
    }

    if (result.error) throw result.error
    return result.data
  },

  async startAttempt(examId, studentName) {
    const { data: exam, error: examErr } = await supabase
      .from('exams')
      .select('*')
      .eq('id', examId)
      .maybeSingle()

    if (examErr || !exam) throw new Error('Invalid or expired link.')
    if (!exam.is_published) throw new Error('This assessment is not published yet.')

    const now = new Date()
    const label = exam.assessment_type === 'assignment' ? 'Assignment' : 'Exam'

    if (exam.start_time) {
      const startAt = parseServerDate(exam.start_time)
      if (startAt && now < startAt) {
        const fmt = startAt.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
        throw new Error(`${label} has not started yet. It opens at ${fmt}.`)
      }
    }

    if (exam.end_time) {
      const endAt = parseServerDate(exam.end_time)
      if (endAt && now > endAt) throw new Error(`${label} has ended. The submission window is closed.`)
    }

    const { studentId, portalToken } = await resolveStudentId(studentName)

    if (exam.subject_id) {
      const { data: enrollment } = await supabase
        .from('subject_students')
        .select('student_id')
        .eq('subject_id', exam.subject_id)
        .eq('student_id', studentId)
        .maybeSingle()

      if (!enrollment) {
        throw new Error(
          'You are not enrolled in this course. Ask your teacher to add you before taking this assessment.'
        )
      }
    }

    const { data: attemptCheck } = await supabase
      .from('student_exam_attempts')
      .select('*')
      .eq('exam_id', exam.id)
      .eq('student_id', studentId)
      .maybeSingle()

    if (attemptCheck?.is_submitted || attemptCheck?.submitted_at) {
      throw new Error('This assessment has already been submitted.')
    }

    let attemptId = attemptCheck?.id
    let startTime = attemptCheck?.start_time || attemptCheck?.started_at

    if (!attemptId) {
      startTime = new Date().toISOString()
      const { data: newAttempt, error: attemptErr } = await supabase
        .from('student_exam_attempts')
        .insert({ exam_id: exam.id, student_id: studentId, start_time: startTime, student_name: studentName?.trim() })
        .select('id, start_time')
        .single()

      if (attemptErr || !newAttempt) throw new Error(formatSupabaseError(attemptErr, 'Could not start attempt'))
      attemptId = newAttempt.id
      startTime = newAttempt.start_time
    }

    return { attemptId, examId: exam.id, startTime, studentName: studentName?.trim(), studentId, portalToken, exam }
  },

  async startAttemptFromPortal(token, examId) {
    if (!token) throw new Error('Invalid portal token.')

    const { data: student, error: studentErr } = await supabase
      .from('students')
      .select('id, full_name')
      .eq('portal_token', token)
      .maybeSingle()

    if (studentErr) throw studentErr
    if (!student) throw new Error('Invalid portal link. Ask your teacher for a new one.')

    const { data: exam, error: examErr } = await supabase
      .from('exams')
      .select('*')
      .eq('id', examId)
      .maybeSingle()

    if (examErr || !exam) throw new Error('Assessment not found.')
    if (!exam.is_published) throw new Error('This assessment is not published yet.')

    const now = new Date()
    const label = exam.assessment_type === 'assignment' ? 'Assignment' : 'Exam'

    if (exam.start_time) {
      const startAt = parseServerDate(exam.start_time)
      if (startAt && now < startAt) {
        const fmt = startAt.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
        throw new Error(`${label} has not started yet. It opens at ${fmt}.`)
      }
    }

    if (exam.end_time && !exam.allow_late_submissions) {
      const endAt = parseServerDate(exam.end_time)
      if (endAt && now > endAt) throw new Error(`${label} has ended.`)
    }

    if (exam.subject_id) {
      const { data: enrollment } = await supabase
        .from('subject_students')
        .select('student_id')
        .eq('subject_id', exam.subject_id)
        .eq('student_id', student.id)
        .maybeSingle()
      if (!enrollment) throw new Error('You are not enrolled in this course.')
    }

    const { data: existing } = await supabase
      .from('student_exam_attempts')
      .select('*')
      .eq('exam_id', exam.id)
      .eq('student_id', student.id)
      .maybeSingle()

    if (existing?.is_submitted || existing?.submitted_at) {
      throw new Error('You have already submitted this assessment.')
    }

    let attemptId = existing?.id
    let startTime = existing?.start_time

    if (!attemptId) {
      startTime = new Date().toISOString()
      const { data: newAttempt, error: attemptErr } = await supabase
        .from('student_exam_attempts')
        .insert({ exam_id: exam.id, student_id: student.id, start_time: startTime, student_name: student.full_name })
        .select('id, start_time')
        .single()
      if (attemptErr || !newAttempt) throw new Error(formatSupabaseError(attemptErr, 'Could not start attempt'))
      attemptId = newAttempt.id
      startTime = newAttempt.start_time
    }

    return { attemptId, examId: exam.id, startTime, studentName: student.full_name, studentId: student.id, exam }
  },

  async getMyResult(attemptId) {
    // First try with results_released filter
    let { data, error } = await supabase
      .from('student_exam_attempts')
      .select('*')
      .eq('id', attemptId)
      .eq('results_released', true)
      .maybeSingle()
    
    // If results_released column doesn't exist or query fails, try without it
    if (error && error.message?.includes('column') && error.message?.includes('does not exist')) {
      const result = await supabase
        .from('student_exam_attempts')
        .select('*')
        .eq('id', attemptId)
        .maybeSingle()
      data = result.data
      error = result.error
    }
    
    if (error) throw error
    return data
  },

  async getPortalData(token) {
    if (!token) throw new Error('Invalid portal link.')

    const { data: student, error: studentErr } = await supabase
      .from('students')
      .select('id, full_name, portal_token, admission_number')
      .eq('portal_token', token)
      .maybeSingle()

    if (studentErr) throw studentErr
    if (!student) throw new Error('Invalid portal token.')

    // Fetch student's assigned tutors
    const { data: tutorAssignments, error: tutorErr } = await supabase
      .from('student_teacher_assignments')
      .select('teacher_id')
      .eq('student_id', student.id)

    if (tutorErr) throw tutorErr

    const tutorIds = (tutorAssignments || []).map(ta => ta.teacher_id)

    // Fetch subjects created by assigned tutors
    let tutorSubjects = []
    if (tutorIds.length > 0) {
      const { data: tutorSubs, error: tutorSubsErr } = await supabase
        .from('subjects')
        .select('id, name, description, teacher_id, class_link')
        .in('teacher_id', tutorIds)

      if (!tutorSubsErr) {
        tutorSubjects = tutorSubs || []
      }
    }

    // Fetch tutor information for subjects
    const teacherIds = [...new Set(tutorSubjects.map(s => s.teacher_id).filter(Boolean))]

    let tutorMap = {}
    if (teacherIds.length > 0) {
      const { data: tutors, error: tutorsErr } = await supabase
        .from('teacher_profiles')
        .select('user_id, full_name, email')
        .in('user_id', teacherIds)

      if (!tutorsErr) {
        tutorMap = (tutors || []).reduce((map, tutor) => {
          map[tutor.user_id] = tutor
          return map
        }, {})
      }
    }

    // Build enrolled subjects from tutor-assigned subjects
    const tutorEnrolledSubjects = tutorSubjects.map(s => {
      const tutor = tutorMap[s.teacher_id]
      return {
        id: s.id,
        name: s.name || 'Unknown Subject',
        description: s.description || '',
        teacher_id: s.teacher_id,
        class_link: s.class_link || null,
        tutor: tutor || null
      }
    })

    // Also fetch direct subject enrollments
    let enrolledSubjects = tutorEnrolledSubjects

    const { data: enrollments, error: enrollErr } = await supabase
      .from('subject_students')
      .select('subject_id, subjects(id, name, description, teacher_id, class_link)')
      .eq('student_id', student.id)

    if (!enrollErr && enrollments && enrollments.length > 0) {
      const directEnrolledSubjects = enrollments.map(e => {
        const tutor = tutorMap[e.subjects?.teacher_id]
        return {
          id: e.subject_id,
          name: e.subjects?.name || 'Unknown Subject',
          description: e.subjects?.description || '',
          teacher_id: e.subjects?.teacher_id,
          class_link: e.subjects?.class_link || null,
          tutor: tutor || null
        }
      })

      // Combine both, removing duplicates
      const subjectMap = new Map()
      for (const s of [...tutorEnrolledSubjects, ...directEnrolledSubjects]) {
        if (!subjectMap.has(s.id)) {
          subjectMap.set(s.id, s)
        }
      }
      enrolledSubjects = Array.from(subjectMap.values())
    }

    const enrolledSubjectIds = enrolledSubjects.map(s => s.id)

    // Fetch notes for each subject
    const notesMap = {}
    if (enrolledSubjectIds.length > 0) {
      const { data: notesData, error: notesErr } = await supabase
        .from('subject_notes')
        .select('*')
        .in('subject_id', enrolledSubjectIds)
      if (!notesErr && notesData) {
        notesData.forEach(note => {
          if (!notesMap[note.subject_id]) {
            notesMap[note.subject_id] = []
          }
          notesMap[note.subject_id].push(note)
        })
      }
    }

    const { data: allAttempts, error: attemptsErr } = await supabase
      .from('student_exam_attempts')
      .select('*')
      .eq('student_id', student.id)
      .order('start_time', { ascending: false })

    if (attemptsErr) throw attemptsErr

    const attemptByExamId = {}
    for (const a of allAttempts || []) {
      if (!attemptByExamId[a.exam_id]) attemptByExamId[a.exam_id] = a
    }

    let availableExams = []

    if (enrolledSubjectIds.length > 0) {
      const { data: exams, error: examsErr } = await supabase
        .from('exams')
        .select('id, title, subject, subject_id, assessment_type, total_marks, start_time, end_time, duration_minutes, is_optional_duration, description, allow_late_submissions')
        .in('subject_id', enrolledSubjectIds)
        .eq('is_published', true)
        .order('created_at', { ascending: false })

      if (examsErr) throw examsErr
      availableExams = exams || []
    }

    const subjectMap = {}

    for (const sub of enrolledSubjects) {
      subjectMap[sub.id] = {
        subject: {
          id: sub.id,
          name: sub.name,
          description: sub.description,
          teacher_id: sub.teacher_id,
          class_link: sub.class_link || null
        },
        tutor: sub.tutor,
        notes: notesMap[sub.id] || [],
        upcoming: [],
        available: [],
        inProgress: [],
        completed: []
      }
    }

    for (const exam of availableExams) {
      const bucket = subjectMap[exam.subject_id]
      if (!bucket) {
        continue
      }

      const attempt = attemptByExamId[exam.id]

      const enrichedExam = {
        ...exam,
        subject_name: bucket.subject.name,
        attempt: attempt || null
      }

      if (!attempt) {
        const now = new Date()
        const notStartedYet = exam.start_time && parseServerDate(exam.start_time) > now
        const alreadyExpired = exam.end_time && parseServerDate(exam.end_time) < now

        if (notStartedYet) {
          bucket.upcoming.push(enrichedExam)
        } else if (alreadyExpired) {
          // Still show expired assessments — UI marks them as overdue/closed
          bucket.available.push({ ...enrichedExam, _expired: true })
        } else {
          bucket.available.push(enrichedExam)
        }
      } else if (attempt.is_submitted || attempt.submitted_at) {
        bucket.completed.push({
          ...enrichedExam,
          results_released: attempt.results_released,
          marks_awarded: attempt.marks_awarded,
          question_comments: attempt.question_comments,
          submitted_at: attempt.submitted_at,
          attempt_id: attempt.id
        })
      } else {
        bucket.inProgress.push({ ...enrichedExam, attempt_id: attempt.id })
      }
    }

    const summary = buildStudentPerformanceSummary(allAttempts || [], availableExams || [])
    return {
      student,
      subjects: Object.values(subjectMap),
      report_summary: summary
    }
  }
}