import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import App from '@renderer/App';

/** Minimal stand-in for the preload bridge: only the channels App uses on boot. */
function stubBridge() {
  const api: Record<string, unknown> = {
    'app:info': async () => ({ mock: true, mockReason: 'forced', platform: 'win32' }),
    'db:info': async () => ({ version: 1, updatedAt: '', entryCount: 42, source: 'test', errors: [] }),
    'devices:list': async () => [],
    'logs:read': async () => [],
    'app:dataInfo': async () => ({ userDataDir: '', backupCount: 2, logCount: 0, appVersion: '1.0.0', electronVersion: '1' }),
    channels: [],
  };
  (window as unknown as { phoneApi: unknown }).phoneApi = api;
}

beforeEach(() => {
  localStorage.clear();
  stubBridge();
});

describe('status bar', () => {
  it('states the real adb mode, database size and backup count', async () => {
    render(<App />);
    expect(await screen.findByText(/42 entries/)).toBeInTheDocument();
    expect(screen.getByText('mock')).toBeInTheDocument();
    expect(screen.getByText(/no phone attached/)).toBeInTheDocument();
    expect(screen.getByText('2 saved')).toBeInTheDocument();
  });

  it('is a landmark, not decoration', async () => {
    render(<App />);
    const bar = await screen.findByLabelText('Status');
    expect(bar.tagName.toLowerCase()).toBe('footer');
  });
});

describe('theme', () => {
  it('starts light and remembers a switch to dark', async () => {
    const { container } = render(<App />);
    await screen.findByLabelText('Status');
    expect(container.querySelector('.po.dark')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Switch to dark theme/i }));
    expect(container.querySelector('.po.dark')).not.toBeNull();
    expect(localStorage.getItem('po-theme')).toBe('dark');
  });

  it('restores the saved theme on the next launch', async () => {
    localStorage.setItem('po-theme', 'dark');
    const { container } = render(<App />);
    await screen.findByLabelText('Status');
    expect(container.querySelector('.po.dark')).not.toBeNull();
  });

  it('offers a sun in dark mode', async () => {
    localStorage.setItem('po-theme', 'dark');
    render(<App />);
    expect(await screen.findByRole('button', { name: /Switch to light theme/i })).toBeInTheDocument();
  });
});
