/*!
 * Foliora Flipbook — About & Developer Attribution Modal
 * Copyright (c) 2026 Mansurul Hakim Shakib <mansurulhakim@gmail.com>
 */
import { BookOpen, Cloud, Mail, ShieldCheck, Sparkles, X } from 'lucide-react';
import { FOLIORA_COPYRIGHT } from '../constants/copyright';

interface AboutModalProps {
  onClose: () => void;
}

export function AboutModal({ onClose }: AboutModalProps) {
  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="about-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-panel about-modal-panel">
        <div className="modal-header">
          <div className="about-header-brand">
            <div className="brand-crest" aria-hidden="true">
              <BookOpen size={18} strokeWidth={1.9} />
            </div>
            <div>
              <h2 id="about-modal-title" className="modal-title">
                {FOLIORA_COPYRIGHT.fullName}
              </h2>
              <span className="brand-meta">
                Version {FOLIORA_COPYRIGHT.version} · Personal 3D Library
              </span>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-ghost btn-icon"
            aria-label="Close About dialog"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        <div className="modal-body about-modal-body">
          <p className="about-lead">
            A lightweight, distraction-free 3D wooden bookshelf and lifelike
            flipbook PDF reader built for calm, focused reading across desktop,
            tablet, and mobile.
          </p>

          <div className="about-highlights">
            <div className="about-highlight-row">
              <ShieldCheck size={16} />
              <span>
                <strong>Private &amp; Offline-First:</strong> Books, covers, and
                Table of Contents stay locally inside your browser storage.
              </span>
            </div>
            <div className="about-highlight-row">
              <Cloud size={16} />
              <span>
                <strong>Minimal Cloud Access:</strong> Optional Google Drive
                sync uses only <code>drive.file</code> scope for Foliora&apos;s
                own folder.
              </span>
            </div>
            <div className="about-highlight-row">
              <Sparkles size={16} />
              <span>
                <strong>Lifelike Ambience:</strong> Real book-paper optics,
                RTL/LTR support, and zero-asset procedural day &amp; night
                soundscapes.
              </span>
            </div>
          </div>

          <div className="about-credit-card">
            <span className="about-credit-eyebrow">
              Created &amp; Developed by
            </span>
            <strong className="about-credit-author">
              {FOLIORA_COPYRIGHT.author}
            </strong>
            <a
              href={`mailto:${FOLIORA_COPYRIGHT.email}`}
              className="about-credit-email"
            >
              <Mail size={14} />
              <span>{FOLIORA_COPYRIGHT.email}</span>
            </a>
            <span className="about-credit-notice">
              {FOLIORA_COPYRIGHT.notice}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
