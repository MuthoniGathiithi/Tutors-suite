import React from 'react'
import { AlertCircle, CheckCircle, Info, AlertTriangle } from 'lucide-react'

export function Alert({ type = 'info', message, onClose }) {
  const types = {
    success: {
      icon: CheckCircle,
      bg: 'alert-success',
      text: 'text-green-800'
    },
    error: {
      icon: AlertCircle,
      bg: 'alert-danger',
      text: 'text-red-800'
    },
    warning: {
      icon: AlertTriangle,
      bg: 'alert-warning',
      text: 'text-yellow-800'
    },
    info: {
      icon: Info,
      bg: 'alert-info',
      text: 'text-blue-800'
    }
  }

  const config = types[type] || types.info
  const Icon = config.icon

  return (
    <div className={`alert ${config.bg} flex items-start gap-3`}>
      <Icon className="w-5 h-5 flex-shrink-0 mt-0.5" />
      <div className="flex-1">
        <p className="text-sm">{message}</p>
      </div>
      {onClose && (
        <button
          onClick={onClose}
          className="flex-shrink-0 ml-2 text-xl leading-none hover:opacity-70"
        >
          ×
        </button>
      )}
    </div>
  )
}

export function Button({ children, variant = 'primary', size = 'md', loading = false, disabled = false, ...props }) {
  const variantClasses = {
    primary: 'btn-primary',
    secondary: 'btn-secondary',
    danger: 'btn-danger',
    success: 'btn-success'
  }

  const sizeClasses = {
    sm: 'btn-sm',
    md: '',
    lg: 'btn-lg'
  }

  return (
    <button
      {...props}
      disabled={loading || disabled}
      className={`btn ${variantClasses[variant]} ${sizeClasses[size]} ${loading ? 'opacity-75' : ''}`}
    >
      {loading ? '...' : children}
    </button>
  )
}

export function Card({ children, className = '' }) {
  return (
    <div className={`card ${className}`}>
      {children}
    </div>
  )
}

export function Badge({ children, type = 'info' }) {
  const types = {
    success: 'badge-success',
    warning: 'badge-warning',
    danger: 'badge-danger',
    info: 'badge-info'
  }

  return (
    <span className={`badge ${types[type] || types.info}`}>
      {children}
    </span>
  )
}

export function Modal({ isOpen, title, children, onClose, onConfirm, confirmText = 'Confirm', cancelText = 'Cancel' }) {
  if (!isOpen) return null

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={e => e.stopPropagation()}>
        <div className="p-6">
          <h2 className="text-xl font-bold text-gray-900 mb-4">{title}</h2>
          <div className="mb-6">
            {children}
          </div>
          <div className="flex gap-3 justify-end">
            <button onClick={onClose} className="btn btn-secondary">
              {cancelText}
            </button>
            {onConfirm && (
              <button onClick={onConfirm} className="btn btn-primary">
                {confirmText}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

export function Spinner({ size = 'md' }) {
  const sizes = {
    sm: 'w-6 h-6',
    md: 'w-10 h-10',
    lg: 'w-16 h-16'
  }

  return <div className={`spinner ${sizes[size] || sizes.md}`} />
}

export function LoadingState({ message = 'Loading...' }) {
  return (
    <div className="flex flex-col items-center justify-center py-12">
      <Spinner size="lg" />
      <p className="text-gray-600 mt-4">{message}</p>
    </div>
  )
}

export function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div className="text-center py-12">
      {Icon && <Icon className="w-16 h-16 text-gray-300 mx-auto mb-4" />}
      <p className="text-gray-600 text-lg">{title}</p>
      {description && <p className="text-gray-500 text-sm mt-2">{description}</p>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  )
}

export function Progress({ value, max = 100, label }) {
  const percentage = (value / max) * 100

  return (
    <div>
      {label && <p className="text-sm font-medium text-gray-700 mb-2">{label}</p>}
      <div className="w-full h-2 bg-gray-200 rounded-full overflow-hidden">
        <div
          className="h-full bg-blue-500 transition-all duration-300"
          style={{ width: `${Math.min(percentage, 100)}%` }}
        />
      </div>
      <p className="text-xs text-gray-600 mt-1">{value} / {max}</p>
    </div>
  )
}

export function Timer({ seconds, critical = 300 }) {
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const secs = seconds % 60

  let timerClass = 'timer-normal'
  if (seconds < critical) {
    timerClass = 'timer-critical'
  } else if (seconds < 900) {
    timerClass = 'timer-warning'
  }

  return (
    <div className={timerClass}>
      {hours > 0 ? (
        `${hours}h ${minutes}m ${secs}s`
      ) : (
        `${minutes}m ${secs}s`
      )}
    </div>
  )
}

export function StatCard({ icon: Icon, label, value, trend }) {
  return (
    <div className="stat-card">
      {Icon && <Icon className="w-8 h-8 text-blue-600" />}
      <div className="stat-value">{value}</div>
      <div className="stat-label">{label}</div>
      {trend && (
        <p className={`text-sm mt-2 ${trend > 0 ? 'text-green-600' : 'text-red-600'}`}>
          {trend > 0 ? '↑' : '↓'} {Math.abs(trend)}%
        </p>
      )}
    </div>
  )
}
