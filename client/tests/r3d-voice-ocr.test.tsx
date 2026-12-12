import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  isSpeechRecognitionSupported,
  mergeTranscript,
  startVoiceQuestion,
  transcriptFromEvent,
  type SpeechRecognitionLike,
} from '@/lib/speech';
import { VoiceQuestionButton } from '@/pages/app/VoiceQuestionButton';
import { OcrFertilizerCard } from '@/pages/app/OcrFertilizerCard';
import { ToastProvider } from '@/providers/ToastProvider';
import { changeAppLanguage } from '@/i18n';
import type { OcrFertilizerResult } from '@/api/types';

const mockOcr = vi.hoisted(() => vi.fn());

vi.mock('@/api/endpoints', () => ({
  api: { assistant: { ocrFertilizer: mockOcr } },
}));

class FakeRecognition implements SpeechRecognitionLike {
  static last: FakeRecognition | null = null;
  lang = '';
  interimResults = false;
  continuous = true;
  onresult: SpeechRecognitionLike['onresult'] = null;
  onerror: SpeechRecognitionLike['onerror'] = null;
  onend: SpeechRecognitionLike['onend'] = null;
  started = false;
  stopped = false;
  constructor() {
    FakeRecognition.last = this;
  }
  start() {
    this.started = true;
  }
  stop() {
    this.stopped = true;
    this.onend?.();
  }
  emit(transcript: string, isFinal = true) {
    this.onresult?.({
      resultIndex: 0,
      results: [{ isFinal, 0: { transcript } }],
    });
  }
}

beforeEach(async () => {
  mockOcr.mockReset();
  FakeRecognition.last = null;
  await changeAppLanguage('bn');
});

describe('speech lib (Web Speech API, bn-BD)', () => {
  it('feature-detects support and hides gracefully without it', () => {
    expect(isSpeechRecognitionSupported({})).toBe(false);
    expect(isSpeechRecognitionSupported({ webkitSpeechRecognition: FakeRecognition })).toBe(true);
    expect(startVoiceQuestion({ onTranscript: vi.fn(), onError: vi.fn(), onEnd: vi.fn(), scope: {} })).toBeNull();
  });

  it('starts a bn-BD session and delivers the transcript', () => {
    const onTranscript = vi.fn();
    const session = startVoiceQuestion({
      onTranscript,
      onError: vi.fn(),
      onEnd: vi.fn(),
      scope: { SpeechRecognition: FakeRecognition },
    });
    expect(session).not.toBeNull();
    expect(FakeRecognition.last?.lang).toBe('bn-BD');
    expect(FakeRecognition.last?.started).toBe(true);
    FakeRecognition.last?.emit('ধানে সার কখন দেব');
    expect(onTranscript).toHaveBeenCalledWith('ধানে সার কখন দেব', true);
    session?.stop();
    expect(FakeRecognition.last?.stopped).toBe(true);
  });

  it('merges transcripts into typed text (still editable)', () => {
    expect(mergeTranscript('', ' ধানে  সার ')).toBe('ধানে সার');
    expect(mergeTranscript('আমার প্রশ্ন', 'ধানে সার')).toBe('আমার প্রশ্ন ধানে সার');
    expect(mergeTranscript('আমার প্রশ্ন', '  ')).toBe('আমার প্রশ্ন');
    expect(
      transcriptFromEvent({ resultIndex: 0, results: [{ isFinal: false, 0: { transcript: ' ধান ' } }] }),
    ).toBe('ধান');
  });
});

describe('VoiceQuestionButton', () => {
  it('renders nothing when speech recognition is unsupported', () => {
    const { container } = render(
      <ToastProvider>
        <VoiceQuestionButton onTranscript={vi.fn()} />
      </ToastProvider>,
    );
    // jsdom has no SpeechRecognition: the mic must be hidden, not broken.
    expect(container.querySelector('button')).toBeNull();
  });

  it('fills the question box from a bn-BD transcript when supported', async () => {
    vi.stubGlobal('SpeechRecognition', FakeRecognition);
    try {
      const onTranscript = vi.fn();
      render(
        <ToastProvider>
          <VoiceQuestionButton onTranscript={onTranscript} />
        </ToastProvider>,
      );
      fireEvent.click(screen.getByRole('button', { name: 'কণ্ঠে প্রশ্ন করুন' }));
      expect(FakeRecognition.last?.lang).toBe('bn-BD');
      FakeRecognition.last?.emit('আলুতে সেচ কখন দেব');
      await waitFor(() => expect(onTranscript).toHaveBeenCalledWith('আলুতে সেচ কখন দেব'));
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

const matchedResult: OcrFertilizerResult = {
  unclear: false,
  unclearReasonBn: null,
  unclearReasonEn: null,
  product: {
    id: 'urea',
    name: 'Urea',
    nameBn: 'ইউরিয়া',
    formula: 'CO(NH₂)₂',
    category: 'nitrogen',
    selectable: true,
    composition: { N: 46 },
  },
  extracted: { name: 'Urea', nameBn: 'ইউরিয়া', npk: '46-0-0', weight: '50 kg', manufacturer: null },
  constrainedToVerifiedList: true,
  disclaimer: { bn: 'ভুল পড়া হতে পারে', en: 'May be misread' },
};

function renderOcrCard() {
  return render(
    <MemoryRouter>
      <ToastProvider>
        <OcrFertilizerCard fertilizerLink="/app/farms/farm-1?tab=fertilizer" />
      </ToastProvider>
    </MemoryRouter>,
  );
}

async function uploadLabel(container: HTMLElement) {
  const input = container.querySelector('input[type="file"]') as HTMLInputElement;
  const file = new File(['fake-image-bytes'], 'label.png', { type: 'image/png' });
  fireEvent.change(input, { target: { files: [file] } });
  await screen.findByAltText('সারের বস্তার লেবেল পড়ুন');
}

describe('OcrFertilizerCard', () => {
  it('shows matched fertilizer, as-printed text, disclaimer and info link', async () => {
    mockOcr.mockResolvedValue(matchedResult);
    const { container } = renderOcrCard();
    await uploadLabel(container);
    fireEvent.click(screen.getByRole('button', { name: 'লেবেল পড়ুন' }));

    // Product name + as-printed name both show ইউরিয়া.
    expect((await screen.findAllByText('ইউরিয়া')).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/N 46%/)).toBeTruthy();
    expect(screen.getByText('46-0-0')).toBeTruthy();
    expect(screen.getByText('50 kg')).toBeTruthy();
    const link = screen.getByRole('link', { name: 'সারের তথ্য দেখুন' });
    expect(link.getAttribute('href')).toBe('/app/farms/farm-1?tab=fertilizer');
    expect(mockOcr).toHaveBeenCalledWith(
      expect.objectContaining({ language: 'bn', imageDataUrl: expect.stringContaining('data:image/png') }),
    );
  });

  it('shows honest unclear for a non-matching label', async () => {
    mockOcr.mockResolvedValue({
      ...matchedResult,
      unclear: true,
      product: null,
      unclearReasonBn: 'নাম স্পষ্ট পড়া যায়নি।',
      extracted: { name: 'Unknown Mix', nameBn: null, npk: null, weight: null, manufacturer: null },
    });
    const { container } = renderOcrCard();
    await uploadLabel(container);
    fireEvent.click(screen.getByRole('button', { name: 'লেবেল পড়ুন' }));

    expect(await screen.findByText('সারটি নিশ্চিতভাবে চেনা যায়নি')).toBeTruthy();
    expect(screen.getByText('Unknown Mix')).toBeTruthy();
  });
});
