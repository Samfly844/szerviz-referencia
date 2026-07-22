'use client'

import { useState, useEffect } from 'react'
import dynamic from 'next/dynamic'

const FeedbackSurveyModal = dynamic(() => import('./FeedbackSurveyModal'), { ssr: false })

const DISMISS_KEY = 'feedback_survey_dismissed'

interface Props {
  trialAgeDays: number
}

export default function FeedbackSurveyTrigger({ trialAgeDays }: Props) {
  const [show, setShow] = useState(false)

  useEffect(() => {
    // 21+ napos TRIAL, és nem zárta be korábban (sessionStorage alapján)
    if (trialAgeDays >= 21 && !sessionStorage.getItem(DISMISS_KEY)) {
      // Kis késleltetés, hogy az oldal betöltés után jelenjék meg
      const t = setTimeout(() => setShow(true), 1500)
      return () => clearTimeout(t)
    }
  }, [trialAgeDays])

  function dismiss() {
    sessionStorage.setItem(DISMISS_KEY, '1')
    setShow(false)
  }

  if (!show) return null
  return <FeedbackSurveyModal onClose={dismiss} />
}
