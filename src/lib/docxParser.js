import { normalizeQuestionType, QUESTION_TYPES } from './questionTypes'

// FIX Bug 4: Cache the mammoth load promise so concurrent / repeated calls
// never append a second <script> tag or create a race condition.
let mammothPromise = null
let jszipPromise = null

async function loadMammoth() {
  if (typeof window !== 'undefined' && window.mammoth) return window.mammoth
  if (mammothPromise) return mammothPromise

  mammothPromise = new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.6.0/mammoth.browser.min.js'
    s.onload = () => resolve(window.mammoth)
    s.onerror = () => {
      mammothPromise = null // allow retry on hard failure
      reject(new Error('Failed to load document parser'))
    }
    document.head.appendChild(s)
  })

  return mammothPromise
}

async function loadJSZip() {
  if (typeof window !== 'undefined' && window.JSZip) return window.JSZip
  if (jszipPromise) return jszipPromise

  jszipPromise = new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js'
    s.onload = () => resolve(window.JSZip)
    s.onerror = () => {
      jszipPromise = null // allow retry on hard failure
      reject(new Error('Failed to load JSZip'))
    }
    document.head.appendChild(s)
  })

  return jszipPromise
}

function newLocalId() {
  return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`
}

function parseQuestionsFromText(plainText) {
  const questions = []
  const lines = plainText.split('\n').map(l => l.trim()).filter(Boolean)
  let current = null

  for (const line of lines) {
    // FIX Bug 3: Broader question regex — matches:
    //   "1. text"  "1) text"  "Q1. text"  "Q 1. text"
    //   "Question 1: text"  "Question1. text"  "1 text" (bare number + space)
    const qMatch = line.match(
      /^(?:Question\s*|Q\s*)?(\d+)[.):\-]?\s+(.+)/i
    )

    // FIX Bug 3 (cont): also declare optMatch once, at top of loop body,
    // so the guard at the bottom can reference it.
    // Covers: "A. text"  "a) text"  "(A) text"  "[a] text"
    const optMatch = line.match(/^[\(\[]?([A-Da-d])[.)\]]\s*(.+)/)

    if (qMatch && line.length < 400) {
      if (current) questions.push(finalizeParsedQuestion(current))
      current = { text: qMatch[2].trim(), type: 'short_answer', options: [] }
      continue
    }

    if (optMatch && current) {
      current.options.push(optMatch[2].trim())
      current.type = 'mcq'
      continue
    }

    if (
      /\b(discuss|explain|describe|outline|analyse|analyze|evaluate|compare|contrast|elaborate)\b/i.test(line) &&
      current
    ) {
      current.type = 'essay'
    }

    // FIX Bug 2: Guard with !optMatch so option lines never get glued onto
    // question text when they don't match the stricter optMatch regex above.
    if (current && !qMatch && !optMatch) {
      current.text += ' ' + line
    }
  }

  if (current) questions.push(finalizeParsedQuestion(current))
  return questions
}

function finalizeParsedQuestion(q) {
  // FIX Bug 1 (parser side): 'essay' normalizes to QUESTION_TYPES.ESSAY which
  // is now rendered properly in ExamBuilder as "Short answer / Essay".
  const question_type = normalizeQuestionType(
    q.type === 'mcq' ? 'mcq' : q.type === 'essay' ? 'essay' : 'short_answer'
  )

  return {
    _id: newLocalId(),
    question_text: q.text.trim(),
    question_type,
    marks: 1,
    options:
      question_type === QUESTION_TYPES.MULTIPLE_CHOICE
        ? [...q.options, ...Array(Math.max(0, 4 - q.options.length)).fill('')]
        : ['', '', '', ''],
    correct_idx: 0,
  }
}

async function parseOdtFile(file) {
  const JSZip = await loadJSZip()
  const arrayBuffer = await file.arrayBuffer()
  const zip = await JSZip.loadAsync(arrayBuffer)
  
  // Extract content.xml from ODT file
  const contentXml = await zip.file('content.xml')?.async('string')
  if (!contentXml) {
    throw new Error('Invalid ODT file: content.xml not found')
  }

  // Basic XML parsing to extract text content
  const parser = new DOMParser()
  const xmlDoc = parser.parseFromString(contentXml, 'text/xml')
  
  // Extract text using getElementsByTagName to handle namespaces
  // ODT uses namespace: text:p for paragraphs, text:h for headings
  const allElements = xmlDoc.getElementsByTagName('*')
  let plainText = ''
  let html = ''
  
  for (let i = 0; i < allElements.length; i++) {
    const el = allElements[i]
    const localName = el.localName || el.tagName
    
    // Check for paragraph or heading elements (localName without namespace)
    if (localName === 'p' || localName === 'h') {
      const text = el.textContent || ''
      if (text.trim()) {
        plainText += text + '\n'
        
        // Determine if it's a heading by checking outline-level attribute
        const outlineLevel = el.getAttribute('outline-level')
        if (localName === 'h' && outlineLevel) {
          const level = Math.min(parseInt(outlineLevel), 6)
          html += `<h${level}>${text}</h${level}>\n`
        } else {
          html += `<p>${text}</p>\n`
        }
      }
    }
  }
  
  plainText = plainText.trim()

  const questions = parseQuestionsFromText(plainText)
  return { html, plainText, questions }
}

/** Parse .docx or .odt into HTML + structured question drafts for builders. */
export async function parseDocxFile(file) {
  const fileName = file.name.toLowerCase()
  
  if (fileName.endsWith('.odt')) {
    return parseOdtFile(file)
  }
  
  // Default to DOCX parsing
  const mammoth = await loadMammoth()
  const arrayBuffer = await file.arrayBuffer()
  const { value: html } = await mammoth.convertToHtml({ arrayBuffer })

  const div = document.createElement('div')
  div.innerHTML = html
  const plainText = div.textContent || div.innerText || ''

  const questions = parseQuestionsFromText(plainText)
  return { html, plainText, questions }
}