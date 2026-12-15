import { useEffect, useRef } from 'react';
import { driver } from 'driver.js';
import 'driver.js/dist/driver.css';

const TOUR_VERSION = 'v1';
const TOUR_STORAGE_PREFIX = `elimupap_onboarding_${TOUR_VERSION}_`;

function getTourStorageKey(userId) {
  return `${TOUR_STORAGE_PREFIX}${String(userId)}`;
}

function hasSeenTour(storageKey) {
  try {
    return Boolean(localStorage.getItem(storageKey));
  } catch {
    return false;
  }
}

function saveTourStatus(storageKey, status) {
  try {
    localStorage.setItem(storageKey, JSON.stringify({
      status,
      version: TOUR_VERSION,
      updatedAt: new Date().toISOString(),
    }));
  } catch {
    // The guide still works when browser storage is unavailable.
  }
}

function getTourSteps() {
  const isDesktop = window.matchMedia('(min-width: 1024px)').matches;
  const viewport = isDesktop ? 'desktop' : 'mobile';
  const navSide = isDesktop ? 'right' : 'top';

  return [
    {
      popover: {
        title: 'Welcome to ElimuPap',
        description: 'Turn your lecture materials into summaries, quizzes, flashcards, and a personalised study plan. This quick guide shows you where to start.',
        align: 'center',
      },
    },
    {
      element: `[data-tour="library-${viewport}"]`,
      popover: {
        title: '1. Organise your units',
        description: 'Open Library to register your semester units. Keeping notes under the right unit makes them easier to find and study.',
        side: navSide,
        align: 'start',
      },
    },
    {
      element: `[data-tour="upload-${viewport}"]`,
      popover: {
        title: '2. Upload your materials',
        description: 'Add PDF, DOCX, PPTX, TXT, Markdown, or image notes. You can choose an existing unit or create a new one during upload.',
        side: navSide,
        align: 'center',
      },
    },
    {
      element: '[data-tour="study-tools"]',
      popover: {
        title: '3. Open a note to study',
        description: 'Open any uploaded note from Library, then choose Summary, Flashcards, Mind Map, or Quiz. These tools are generated from your material.',
        side: 'top',
        align: 'center',
      },
    },
    {
      element: `[data-tour="tutor-${viewport}"]`,
      popover: {
        title: '4. Ask the AI Tutor',
        description: 'Select a note from Notes & Menu so the tutor has the right context. Use Verify vs Note to cross-check an answer against your material.',
        side: navSide,
        align: 'start',
      },
    },
    {
      element: `[data-tour="study-plan-${viewport}"]`,
      popover: {
        title: '5. Plan your revision',
        description: 'Add exams or upload a timetable, then generate your adaptive study plan. You can replay this guide anytime using Guide on the Dashboard or Profile.',
        side: navSide,
        align: 'start',
      },
    },
  ];
}

export default function OnboardingTour({ userId, requested = false, onClose }) {
  const driverRef = useRef(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!userId) return undefined;

    const storageKey = getTourStorageKey(userId);
    if (!requested && hasSeenTour(storageKey)) return undefined;

    let cancelled = false;
    const startTimer = window.setTimeout(() => {
      if (cancelled) return;

      const instance = driver({
        steps: getTourSteps(),
        animate: true,
        smoothScroll: true,
        scrollIntoView: { block: 'center', inline: 'nearest' },
        allowClose: true,
        allowKeyboardControl: true,
        allowPageInteraction: false,
        overlayClickBehavior: 'none',
        overlayColor: '#020617',
        overlayOpacity: 0.72,
        stagePadding: 7,
        stageRadius: 14,
        disableActiveInteraction: true,
        skipMissingElement: true,
        popoverClass: 'elimupap-tour-popover',
        popoverOffset: 14,
        showProgress: true,
        progressText: 'Step {{current}} of {{total}}',
        nextBtnText: 'Next →',
        prevBtnText: '← Back',
        doneBtnText: 'Start studying',
        closeBtnLabel: 'Skip tour',
        focus: 'popover',
        onPopoverRender: (popover) => {
          popover.wrapper.setAttribute('role', 'dialog');
          popover.wrapper.setAttribute('aria-modal', 'true');
          popover.wrapper.setAttribute('aria-label', 'ElimuPap interactive app guide');
          popover.nextButton.classList.add('elimupap-tour-primary-btn');
          popover.previousButton.classList.add('elimupap-tour-secondary-btn');
          popover.footerButtons.classList.add('elimupap-tour-footer-buttons');

          const skipButton = document.createElement('button');
          skipButton.type = 'button';
          skipButton.className = 'driver-popover-footer-btn elimupap-tour-skip-btn';
          skipButton.textContent = 'Skip tour';
          skipButton.setAttribute('aria-label', 'Skip the ElimuPap app guide');
          skipButton.addEventListener('click', () => {
            saveTourStatus(storageKey, 'skipped');
            instance.destroy();
          });
          popover.footerButtons.prepend(skipButton);
        },
        onDestroyStarted: (_element, _step, { reason }) => {
          saveTourStatus(storageKey, reason === 'done' ? 'completed' : 'skipped');
          instance.destroy();
        },
        onDestroyed: () => {
          driverRef.current = null;
          if (!cancelled) onCloseRef.current?.();
        },
      });

      driverRef.current = instance;
      instance.drive();
    }, 500);

    return () => {
      cancelled = true;
      window.clearTimeout(startTimer);
      if (driverRef.current) {
        driverRef.current.destroy();
        driverRef.current = null;
      }
    };
  }, [userId, requested]);

  return null;
}
