import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { About } from '@renderer/screens/About';
import { EXTERNAL_LINKS } from '@shared/externalLinks';

const openExternal = vi.fn(async () => ({ ok: true }));
const onClose = vi.fn();

beforeEach(() => {
  openExternal.mockClear();
  onClose.mockClear();
  (window as unknown as { phoneApi: unknown }).phoneApi = {
    'app:openExternal': openExternal,
    channels: ['app:openExternal'],
  };
});

function renderAbout(mock = false, version = '1.0.0') {
  return render(<About appVersion={version} mock={mock} onClose={onClose} />);
}

describe('About popup', () => {
  it('is a labelled modal dialog', () => {
    renderAbout();
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAccessibleName('About Phone Optimizer');
  });

  it('closes on Escape', () => {
    renderAbout();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes from its own button', () => {
    renderAbout();
    fireEvent.click(screen.getByRole('button', { name: /Close about/i }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes when the backdrop is clicked', () => {
    const { container } = renderAbout();
    const backdrop = container.querySelector('.modal-backdrop')!;
    fireEvent.click(backdrop);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('credits the developer by name', () => {
    renderAbout();
    expect(screen.getByText('Developed by Shaheer')).toBeInTheDocument();
  });

  it('shows the version it was given', () => {
    renderAbout(false, '1.2.3');
    expect(screen.getByText(/version 1\.2\.3/)).toBeInTheDocument();
  });

  it('says when it is running against a mock device', () => {
    renderAbout(true);
    expect(screen.getByText(/mock device/)).toBeInTheDocument();
  });

  it('lists GitHub, Buy me a coffee and Instagram with their handles', () => {
    renderAbout();
    expect(screen.getByText('GitHub')).toBeInTheDocument();
    expect(screen.getByText('Buy me a coffee')).toBeInTheDocument();
    expect(screen.getByText('Instagram')).toBeInTheDocument();
    expect(screen.getAllByText('shaheer0.0')).toHaveLength(2);
    expect(screen.getByText('shaheer-00')).toBeInTheDocument();
  });

  it('opens each link in the browser through the allowlisted channel', () => {
    renderAbout();
    fireEvent.click(screen.getByRole('button', { name: /GitHub/i }));
    expect(openExternal).toHaveBeenCalledWith(EXTERNAL_LINKS.github);
    fireEvent.click(screen.getByRole('button', { name: /Buy me a coffee/i }));
    expect(openExternal).toHaveBeenCalledWith(EXTERNAL_LINKS.coffee);
    fireEvent.click(screen.getByRole('button', { name: /Instagram/i }));
    expect(openExternal).toHaveBeenCalledWith(EXTERNAL_LINKS.instagram);
    expect(openExternal).toHaveBeenCalledTimes(3);
  });

  it('claims no telemetry and no root, matching the rest of the app', () => {
    renderAbout();
    expect(screen.getByText(/No telemetry/)).toBeInTheDocument();
    expect(screen.getByText(/ever required/)).toBeInTheDocument();
  });
});
