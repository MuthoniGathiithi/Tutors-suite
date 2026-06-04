import { monitoringService, supabase } from './supabase'

const RTC_CONFIG = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:global.stun.twilio.com:3478' }
    // Note: For production, add TURN servers for better connectivity behind firewalls
    // Example: { urls: 'turn:your-turn-server.com:3478', username: 'user', credential: 'pass' }
  ]
}

const RECONNECT_DELAY_MS = 3000
const MAX_RECONNECT_ATTEMPTS = 15
const OFFER_INTERVAL_MS = 8000

function signalingChannel(attemptId) {
  return supabase.channel(`webrtc:${attemptId}`, {
    config: { broadcast: { self: false } }
  })
}

/** Supabase Realtime v2 requires type: 'broadcast' on send */
function broadcastSend(channel, event, payload) {
  if (!channel) return
  channel.send({ type: 'broadcast', event, payload })
}

function eventPayload(msg) {
  if (msg == null) return null
  return msg.payload !== undefined ? msg.payload : msg
}

function attachVideoElement(videoEl, stream) {
  if (!videoEl || !stream) return
  videoEl.srcObject = stream
  const playPromise = videoEl.play()
  if (playPromise?.catch) {
    playPromise.catch(() => {
      /* autoplay blocked until user gesture — muted should work */
    })
  }
}

function streamFromTrackEvent(event) {
  if (event.streams?.[0]) return event.streams[0]
  if (event.track) return new MediaStream([event.track])
  return null
}

function isFullscreenActive() {
  return !!(
    document.fullscreenElement ||
    document.webkitFullscreenElement ||
    document.mozFullScreenElement ||
    document.msFullscreenElement
  )
}

// ═══════════════════════════════════════════════════════════════════════════
//  ExamMonitor — student-side proctoring + WebRTC uplink
// ═══════════════════════════════════════════════════════════════════════════
export class ExamMonitor {
  constructor(attemptId, options = {}) {
    if (typeof options === 'function') {
      options = { onViolationAlert: options }
    }

    this.attemptId = attemptId
    this.onViolationAlert = options.onViolationAlert || null
    this.onCriticalTrigger = options.onCriticalTrigger || null
    this.requireFullscreen = false // Disabled fullscreen requirement

    this.onViolation = null
    this.onAlert = null
    this.onStream = null

    this.tabSwitches = 0
    this.fullscreenExits = 0
    this.focusLosses = 0
    this.securityBlocks = 0
    this.stream = null
    this._pc = null
    this._channel = null
    this._reconnectAttempts = 0
    this._reconnectTimer = null
    this._offerInterval = null
    this._stopped = false
    this._videoElement = null
    this._iceQueue = []
    this._remoteReady = false

    this._tabListener = this.handleVisibilityChange.bind(this)
    this._fsListener = this.handleFullscreenChange.bind(this)
    this._blurListener = this.handleWindowBlur.bind(this)
    this._securityKeysListener = this.handleSecurityKeys.bind(this)
    // Removed Escape key blocking - it makes the interface feel frozen
    // this._escListener = this.handleEscapeKey.bind(this)
    this._contextMenuListener = (e) => {
      e.preventDefault()
      this.logViolation('RIGHT_CLICK', 'Student attempted to open context menu.', 'warning')
    }
    this._inputBlockListener = (e) => {
      // Allow copy/cut/paste inside answer input fields so students can type normally
      const active = document.activeElement
      const isAnswerField = !!(
        active && (
          active.tagName === 'INPUT' ||
          active.tagName === 'TEXTAREA' ||
          active.isContentEditable ||
          (active.closest && active.closest('input, textarea, [contenteditable]'))
        )
      )
      if (isAnswerField) return

      e.preventDefault()
      const label = e.type === 'copy' ? 'copy' : e.type === 'cut' ? 'cut' : 'paste'
      this.logViolation(
        'INPUT_BLOCKED',
        `Blocked ${label} action (Ctrl+C / Ctrl+V / Ctrl+X).`,
        'warning'
      )
    }
  }

  getViolationStats() {
    return {
      tabSwitches: this.tabSwitches,
      fullscreenExits: this.fullscreenExits,
      focusLosses: this.focusLosses,
      securityBlocks: this.securityBlocks,
      total: this.tabSwitches + this.fullscreenExits + this.focusLosses + this.securityBlocks
    }
  }

  async startMonitoring(videoElement) {
    if (videoElement) this._videoElement = videoElement
    return this.start(this._videoElement)
  }

  stopMonitoring() {
    return this.stop()
  }

  async _flushIceQueue() {
    if (!this._pc || !this._remoteReady) return
    while (this._iceQueue.length) {
      const candidate = this._iceQueue.shift()
      try {
        await this._pc.addIceCandidate(new RTCIceCandidate(candidate))
      } catch (e) {
        console.warn('ICE candidate error:', e)
      }
    }
  }

  async _queueIceCandidate(candidate) {
    if (!candidate) return
    if (!this._pc || !this._remoteReady) {
      this._iceQueue.push(candidate)
      return
    }
    try {
      await this._pc.addIceCandidate(new RTCIceCandidate(candidate))
    } catch (e) {
      console.warn('ICE candidate error:', e)
    }
  }

  async start(videoElement) {
    this._stopped = false
    this._videoElement = videoElement || null

    if (this.requireFullscreen) {
      await requestFullscreen(document.documentElement)
    }

    try {
      const preStream = typeof window !== 'undefined' ? window.__examWebcamStream : null
      if (preStream?.active) {
        this.stream = preStream
      } else {
        this.stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            width: { ideal: 640 },
            height: { ideal: 480 },
            facingMode: 'user',
            frameRate: { ideal: 15, max: 24 }
          }
        })
      }

      attachVideoElement(this._videoElement, this.stream)
      this._watchWebcamTracks()
      if (this.onStream) this.onStream(this.stream)
    } catch (err) {
      await this.logViolation(
        'WEBCAM_ERROR',
        'Webcam access denied or camera disconnected.',
        'critical'
      )
      throw err
    }

    document.addEventListener('visibilitychange', this._tabListener)
    document.addEventListener('fullscreenchange', this._fsListener)
    document.addEventListener('webkitfullscreenchange', this._fsListener)
    document.addEventListener('mozfullscreenchange', this._fsListener)
    document.addEventListener('MSFullscreenChange', this._fsListener)
    window.addEventListener('blur', this._blurListener)
    document.addEventListener('contextmenu', this._contextMenuListener)
    document.addEventListener('copy', this._inputBlockListener)
    document.addEventListener('cut', this._inputBlockListener)
    document.addEventListener('paste', this._inputBlockListener)
    // Register keydown listener in bubble phase (false) to allow input fields to receive events first
    window.addEventListener('keydown', this._securityKeysListener, false)
    // Removed Escape key listener registration
    // window.addEventListener('keydown', this._escListener, true)

    this._channel = signalingChannel(this.attemptId)
    this._channel
      .on('broadcast', { event: 'ice' }, (msg) => {
        this._queueIceCandidate(eventPayload(msg))
      })
      .on('broadcast', { event: 'answer' }, async (msg) => {
        const answer = eventPayload(msg)
        try {
          if (this._pc && answer) {
            await this._pc.setRemoteDescription(new RTCSessionDescription(answer))
            this._remoteReady = true
            await this._flushIceQueue()
          }
        } catch (e) {
          console.warn('Remote answer error:', e)
        }
      })
      .on('broadcast', { event: 'viewer_ready' }, () => {
        if (!this._stopped) this.initiateWebRTCConnection()
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED' && !this._stopped) {
          this.initiateWebRTCConnection()
          this._startOfferHeartbeat()
        }
      })
  }

  _startOfferHeartbeat() {
    clearInterval(this._offerInterval)
    this._offerInterval = setInterval(() => {
      if (this._stopped) return
      const state = this._pc?.connectionState
      if (!state || state === 'failed' || state === 'disconnected' || state === 'new') {
        this.initiateWebRTCConnection()
      }
    }, OFFER_INTERVAL_MS)
  }

  _watchWebcamTracks() {
    if (!this.stream) return
    this.stream.getVideoTracks().forEach(track => {
      track.onended = () => {
        this.logViolation(
          'WEBCAM_DISCONNECTED',
          'Webcam turned off or disconnected during the exam.',
          'critical'
        )
      }
    })
  }

  _scheduleReconnect() {
    if (this._stopped || this._reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) return
    clearTimeout(this._reconnectTimer)
    this._reconnectTimer = setTimeout(() => {
      this._reconnectAttempts += 1
      if (!this._stopped && this.stream?.active) {
        this.initiateWebRTCConnection()
      }
    }, RECONNECT_DELAY_MS)
  }

  async initiateWebRTCConnection() {
    if (this._stopped || !this.stream?.active) return

    if (this._pc) {
      this._pc.close()
      this._pc = null
    }
    this._iceQueue = []
    this._remoteReady = false

    this._pc = new RTCPeerConnection(RTC_CONFIG)
    this.stream.getTracks().forEach(track => this._pc.addTrack(track, this.stream))

    this._pc.onicecandidate = (event) => {
      if (event.candidate) {
        broadcastSend(this._channel, 'ice', event.candidate)
      }
    }

    this._pc.onconnectionstatechange = () => {
      const state = this._pc?.connectionState
      if (state === 'connected') {
        this._reconnectAttempts = 0
      } else if (state === 'failed' || state === 'disconnected') {
        this._scheduleReconnect()
      }
    }

    try {
      const offer = await this._pc.createOffer({
        offerToReceiveAudio: false,
        offerToReceiveVideo: false,
        iceRestart: this._reconnectAttempts > 0
      })
      await this._pc.setLocalDescription(offer)
      broadcastSend(this._channel, 'offer', offer)
    } catch (err) {
      console.error('WebRTC offer failed:', err)
      this._scheduleReconnect()
    }
  }

  _emitViolation(payload) {
    if (this.onViolationAlert) this.onViolationAlert(payload)
    if (this.onViolation) this.onViolation(payload)

    const alert = {
      message: payload.description,
      eventType: payload.eventType,
      severity: payload.severity,
      timestamp: Date.now()
    }
    if (this.onAlert) this.onAlert(alert)
  }

  async logViolation(eventType, description, severity = 'warning') {
    const payload = { eventType, description, severity }
    try {
      await monitoringService.logEvent(this.attemptId, eventType, description, severity)
      this._emitViolation(payload)
    } catch (err) {
      console.error('Failed to log violation:', err)
      this._emitViolation(payload)
    }

    if (eventType === 'SECURITY_SHORTCUT_BLOCKED') this.securityBlocks++
  }

  handleVisibilityChange() {
    if (document.hidden) {
      this.tabSwitches++
      this.logViolation(
        'TAB_SWITCH',
        `Student switched tabs or minimized the window (${this.tabSwitches}).`,
        'critical'
      )
    }
  }

  handleWindowBlur() {
    // Only log focus loss if the document is NOT hidden (to avoid duplicate with TAB_SWITCH)
    if (document.hidden) return
    // Debounce to prevent multiple rapid blur events
    if (this._blurTimeout) return
    this._blurTimeout = setTimeout(() => {
      this._blurTimeout = null
    }, 500)
    this.focusLosses++
    this.logViolation(
      'FOCUS_LOSS',
      `Exam window lost focus (${this.focusLosses}).`,
      'warning'
    )
  }

  handleFullscreenChange() {
    // Fullscreen monitoring disabled - no longer a violation
    // Tab switching is now the primary monitoring mechanism
  }

  // Removed handleEscapeKey - blocking Escape makes the interface feel frozen
  // handleEscapeKey(e) {
  //   if (e.key === 'Escape' && this.requireFullscreen && isFullscreenActive()) {
  //     e.preventDefault()
  //     e.stopPropagation()
  //   }
  // }

  handleSecurityKeys(e) {
    const isMac = /Mac|iPhone|iPad/i.test(navigator.platform)
    const mod = isMac ? e.metaKey : e.ctrlKey

    // Only block specific dangerous shortcuts - allow everything else by default
    // This ensures normal typing (including Space, Enter, Backspace, etc.) always works

    const isDevTools =
      e.key === 'F12' ||
      (e.ctrlKey && e.shiftKey && /^(I|J|C)$/i.test(e.key)) ||
      (e.metaKey && e.altKey && /^(I|J)$/i.test(e.key))

    const isSearch = mod && /^f$/i.test(e.key)
    const isClipboard = mod && /^[cvx]$/i.test(e.key)

    if (isDevTools) {
      e.preventDefault()
      e.stopPropagation()
      this.logViolation(
        'SECURITY_SHORTCUT_BLOCKED',
        'Blocked DevTools shortcut (F12 or inspector keys).',
        'critical'
      )
      return
    }

    if (isSearch || isClipboard) {
      e.preventDefault()
      e.stopPropagation()
      const action = isSearch ? 'find' : e.key.toUpperCase()
      this.logViolation(
        'SECURITY_SHORTCUT_BLOCKED',
        `Blocked keyboard shortcut: ${action}.`,
        'warning'
      )
    }

    // Allow all other keys to pass through normally
    // This includes Space, Enter, Backspace, all letters, numbers, punctuation, etc.
  }

  stop() {
    this._stopped = true
    clearTimeout(this._reconnectTimer)
    clearInterval(this._offerInterval)

    document.removeEventListener('visibilitychange', this._tabListener)
    document.removeEventListener('fullscreenchange', this._fsListener)
    document.removeEventListener('webkitfullscreenchange', this._fsListener)
    document.removeEventListener('mozfullscreenchange', this._fsListener)
    document.removeEventListener('MSFullscreenChange', this._fsListener)
    window.removeEventListener('blur', this._blurListener)
    document.removeEventListener('contextmenu', this._contextMenuListener)
    document.removeEventListener('copy', this._inputBlockListener)
    document.removeEventListener('cut', this._inputBlockListener)
    document.removeEventListener('paste', this._inputBlockListener)
    window.removeEventListener('keydown', this._securityKeysListener, false)
    // Removed Escape key listener cleanup
    // window.removeEventListener('keydown', this._escListener, true)

    if (this._pc) {
      this._pc.close()
      this._pc = null
    }
    if (this._channel) {
      supabase.removeChannel(this._channel)
      this._channel = null
    }
    if (this.stream && this.stream !== window.__examWebcamStream) {
      this.stream.getTracks().forEach(t => t.stop())
    }
    this.stream = null
    if (window.__examWebcamStream) {
      window.__examWebcamStream.getTracks().forEach(t => t.stop())
      delete window.__examWebcamStream
    }
  }
}

// ═══════════════════════════════════════════════════════════════════════════
//  LecturerViewer — teacher-side WebRTC
// ═══════════════════════════════════════════════════════════════════════════
export class LecturerViewer {
  constructor(attemptId, onStream, onStatusChange) {
    this.attemptId = attemptId
    this.onStream = onStream
    this.onStatusChange = onStatusChange
    this._pc = null
    this._channel = null
    this._stopped = false
    this._lastStream = null
    this._reconnectTimer = null
    this._pendingOffer = null
    this._iceQueue = []
    this._remoteReady = false
  }

  async _flushIceQueue() {
    if (!this._pc || !this._remoteReady) return
    while (this._iceQueue.length) {
      const candidate = this._iceQueue.shift()
      try {
        await this._pc.addIceCandidate(new RTCIceCandidate(candidate))
      } catch (e) {
        console.warn('Viewer ICE error:', e)
      }
    }
  }

  async _queueIceCandidate(candidate) {
    if (!candidate) return
    if (!this._pc || !this._remoteReady) {
      this._iceQueue.push(candidate)
      return
    }
    try {
      await this._pc.addIceCandidate(new RTCIceCandidate(candidate))
    } catch (e) {
      console.warn('Viewer ICE error:', e)
    }
  }

  async start() {
    this._stopped = false
    this.onStatusChange?.('connecting')

    this._channel = signalingChannel(this.attemptId)
    this._channel
      .on('broadcast', { event: 'offer' }, (msg) => {
        const offer = eventPayload(msg)
        this._pendingOffer = offer
        this._handleOffer(offer)
      })
      .on('broadcast', { event: 'ice' }, (msg) => {
        this._queueIceCandidate(eventPayload(msg))
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          this.onStatusChange?.('waiting')
          broadcastSend(this._channel, 'viewer_ready', { at: Date.now() })
        } else if (status !== 'SUBSCRIBED' && !this._stopped) {
          this.onStatusChange?.('disconnected')
          this._scheduleReconnect()
        }
      })
  }

  _scheduleReconnect() {
    if (this._stopped) return
    clearTimeout(this._reconnectTimer)
    this._reconnectTimer = setTimeout(() => {
      if (this._stopped) return
      if (this._pendingOffer) {
        this.onStatusChange?.('reconnecting')
        this._handleOffer(this._pendingOffer)
      } else {
        this.onStatusChange?.('waiting')
        broadcastSend(this._channel, 'viewer_ready', { at: Date.now() })
      }
    }, RECONNECT_DELAY_MS)
  }

  async _handleOffer(offer) {
    if (this._stopped || !offer) return

    try {
      this.onStatusChange?.('negotiating')
      if (this._pc) {
        this._pc.close()
        this._pc = null
      }
      this._iceQueue = []
      this._remoteReady = false

      this._pc = new RTCPeerConnection(RTC_CONFIG)

      this._pc.onicecandidate = (event) => {
        if (event.candidate) {
          broadcastSend(this._channel, 'ice', event.candidate)
        }
      }

      this._pc.ontrack = (event) => {
        const remote = streamFromTrackEvent(event)
        if (remote) {
          this._lastStream = remote
          this.onStream?.(remote)
          this.onStatusChange?.('connected')
        }
      }

      this._pc.onconnectionstatechange = () => {
        const state = this._pc?.connectionState
        if (state === 'connected') {
          this.onStatusChange?.('connected')
          if (this._lastStream) this.onStream?.(this._lastStream)
        } else if (state === 'failed' || state === 'disconnected') {
          this.onStatusChange?.('reconnecting')
          this._scheduleReconnect()
        }
      }

      await this._pc.setRemoteDescription(new RTCSessionDescription(offer))
      this._remoteReady = true
      await this._flushIceQueue()

      const answer = await this._pc.createAnswer()
      await this._pc.setLocalDescription(answer)
      broadcastSend(this._channel, 'answer', answer)
    } catch (e) {
      console.error('WebRTC answer failed:', e)
      this.onStatusChange?.('error')
      this._scheduleReconnect()
    }
  }

  requestStream() {
    broadcastSend(this._channel, 'viewer_ready', { at: Date.now() })
  }

  stop() {
    this._stopped = true
    clearTimeout(this._reconnectTimer)
    if (this._pc) {
      this._pc.close()
      this._pc = null
    }
    if (this._channel) {
      supabase.removeChannel(this._channel)
      this._channel = null
    }
  }
}

export { attachVideoElement }

export const checkWebcamStatus = async () => {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { width: 320, height: 240 }
    })
    stream.getTracks().forEach(track => track.stop())
    return { available: true }
  } catch (error) {
    return { available: false, error: error.message }
  }
}

export const requestFullscreen = async (element) => {
  const el = element || document.documentElement
  try {
    if (el.requestFullscreen) await el.requestFullscreen()
    else if (el.webkitRequestFullscreen) await el.webkitRequestFullscreen()
    else if (el.mozRequestFullScreen) await el.mozRequestFullScreen()
    else if (el.msRequestFullscreen) await el.msRequestFullscreen()
    return true
  } catch (error) {
    console.error('Fullscreen error:', error)
    return false
  }
}

export const exitFullscreen = async () => {
  try {
    if (document.exitFullscreen) await document.exitFullscreen()
    else if (document.webkitExitFullscreen) await document.webkitExitFullscreen()
    else if (document.mozCancelFullScreen) await document.mozCancelFullScreen()
    else if (document.msExitFullscreen) await document.msExitFullscreen()
    return true
  } catch (error) {
    console.error('Exit fullscreen error:', error)
    return false
  }
}

export const isFullscreen = isFullscreenActive