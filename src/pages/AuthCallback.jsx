import React, { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { authService } from '../services/supabase'

/**
 * Mount this component on the route: /auth/callback
 * Supabase redirects here after user clicks the magic link in their email.
 */
export default function AuthCallback() {
  const navigate = useNavigate()
  const [error, setError] = useState('')
  const [isProcessing, setIsProcessing] = useState(true)

  useEffect(() => {
    const processCallback = async () => {
      try {
        // ✅ handleCallback validates the magic link and creates/updates user profile
        const result = await authService.handleCallback()
        
        // If we reach here, user is authenticated
        setIsProcessing(false)
        const target = result?.role === 'admin' ? '/admin' : '/teacher'
        navigate(target, { replace: true })
      } catch (err) {
        console.error('Auth callback error:', err)
        const msg = err.message || 'Authentication failed. Please try signing in again.'
        if (msg.toLowerCase().includes('email not granted access')) {
          navigate('/teacher/login?reason=not-granted', { replace: true })
          return
        }
        setError(msg)
        setIsProcessing(false)
      }
    }

    processCallback()
  }, [navigate])

  if (error) {
    return (
      <div className="page-shell min-h-screen bg-white flex items-center justify-center px-4 sm:px-6 py-8">
        <div className="w-full max-w-md text-center">
          <div className="p-6 rounded-2xl border border-red-200 bg-red-50">
            <p className="text-red-700 font-semibold mb-2">❌ Sign-In Failed</p>
            <p className="text-red-600 text-sm mb-4">{error}</p>
            <p className="text-gray-600 text-xs mb-4">
              This link may have expired. Request a new sign-in link.
            </p>
            <button
              onClick={() => navigate('/teacher/login', { replace: true })}
              className="px-5 py-2 rounded-lg bg-purple-600 text-white text-sm font-medium hover:bg-purple-700 transition-colors"
            >
              Back to Sign In
            </button>
          </div>
        </div>
      </div>
    )
  }

  if (isProcessing) {
    return (
      <div className="page-shell min-h-screen bg-white flex items-center justify-center px-4">
        <div className="text-center">
          <div className="w-10 h-10 border-3 border-purple-200 border-t-purple-600 rounded-full animate-spin mx-auto mb-4" />
          <p className="text-gray-600 text-sm">Signing you in…</p>
        </div>
      </div>
    )
  }

  // Redirect is happening
  return null
}