import React from 'react'
import TextAnswerBlock from './TextAnswerBlock'

export default function EssayBlock(props) {
  return (
    <TextAnswerBlock
      {...props}
      minRows={8}
      placeholder={props.placeholder || 'Write your essay response here...'}
    />
  )
}
