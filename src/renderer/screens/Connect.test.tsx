import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Connect } from '@renderer/screens/Connect';
import type { Device } from '@renderer/ui/api';

const phoneA: Device = { serial: 'RZCW71C16TT', state: 'connected', model: 'Galaxy S23 Ultra' };
const phoneB: Device = { serial: 'emulator-5554', state: 'connected', model: 'Pixel 8' };

const base = {
  serial: phoneA.serial,
  onSelect: () => {},
  onConnect: async () => {},
};

describe('Connect', () => {
  it('asks for a phone when none is attached', () => {
    render(<Connect {...base} connected={false} state="none" serial="" devices={[]} />);
    expect(screen.getByText('Plug in your phone')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Rescan/i })).toBeEnabled();
  });

  it('shows the Allow prompt for an unauthorized phone', () => {
    render(<Connect {...base} connected={false} state="unauthorized" devices={[{ serial: 'X', state: 'unauthorized' }]} />);
    expect(screen.getByText('Tap Allow on your phone')).toBeInTheDocument();
  });

  it('asks which phone when more than one is attached and lists real serials', () => {
    render(<Connect {...base} connected state="connected" devices={[phoneA, phoneB]} />);
    expect(screen.getByText('Which phone?')).toBeInTheDocument();
    expect(screen.getByText('[RZCW71C16TT]')).toBeInTheDocument();
    expect(screen.getByText('[emulator-5554]')).toBeInTheDocument();
    expect(screen.queryByText('[SERIAL]')).not.toBeInTheDocument();
  });

  it('selects the phone the user picks', () => {
    const onSelect = vi.fn();
    render(<Connect {...base} onSelect={onSelect} connected state="connected" devices={[phoneA, phoneB]} />);
    fireEvent.click(screen.getByRole('button', { name: /Pixel 8/i }));
    expect(onSelect).toHaveBeenCalledWith('emulator-5554');
  });

  it('marks the current phone as chosen', () => {
    render(<Connect {...base} connected state="connected" devices={[phoneA, phoneB]} />);
    expect(screen.getByRole('button', { name: /Galaxy S23 Ultra/i })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /Pixel 8/i })).toHaveAttribute('aria-pressed', 'false');
  });

  it('stays simple with a single connected phone', () => {
    render(<Connect {...base} connected state="connected" devices={[phoneA]} />);
    expect(screen.getByText('You are connected')).toBeInTheDocument();
    expect(screen.queryByText('Which phone?')).not.toBeInTheDocument();
  });

  it('marks the panel buttons as expandable, not inert', () => {
    render(<Connect {...base} connected={false} state="none" serial="" devices={[]} />);
    const wireless = screen.getByRole('button', { name: /Use wireless debugging/i });
    const guide = screen.getByRole('button', { name: /Setup guide/i });
    expect(wireless).toHaveAttribute('aria-expanded', 'false');
    expect(guide).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(guide);
    expect(guide).toHaveAttribute('aria-expanded', 'true');
  });

  it('opens the wireless debugging panel with the fields it needs', () => {
    render(<Connect {...base} connected={false} state="none" serial="" devices={[]} />);
    fireEvent.click(screen.getByRole('button', { name: /Use wireless debugging/i }));
    expect(screen.getByText('Connect without a cable')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('192.168.1.24')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('37105')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('123456')).toBeInTheDocument();
    // Nothing typed yet: both actions stay disabled.
    expect(screen.getByRole('button', { name: 'Pair' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Connect' })).toBeDisabled();
  });

  it('gates pairing on a valid host, port and 6-digit code', () => {
    render(<Connect {...base} connected={false} state="none" serial="" devices={[]} />);
    fireEvent.click(screen.getByRole('button', { name: /Use wireless debugging/i }));
    fireEvent.change(screen.getByPlaceholderText('192.168.1.24'), { target: { value: '192.168.1.24' } });
    fireEvent.change(screen.getByPlaceholderText('37105'), { target: { value: '37105' } });
    expect(screen.getByRole('button', { name: 'Connect' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Pair' })).toBeDisabled();

    fireEvent.change(screen.getByPlaceholderText('123456'), { target: { value: '12345' } });
    expect(screen.getByText('Code is 6 digits.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pair' })).toBeDisabled();

    fireEvent.change(screen.getByPlaceholderText('123456'), { target: { value: '123456' } });
    expect(screen.getByRole('button', { name: 'Pair' })).toBeEnabled();
  });

  it('rejects a host that could be re-interpreted', () => {
    render(<Connect {...base} connected={false} state="none" serial="" devices={[]} />);
    fireEvent.click(screen.getByRole('button', { name: /Use wireless debugging/i }));
    fireEvent.change(screen.getByPlaceholderText('192.168.1.24'), { target: { value: 'evil; rm -rf /' } });
    expect(screen.getByText('Host looks wrong.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Connect' })).toBeDisabled();
  });

  it('opens a real setup guide instead of a dead button', () => {
    render(<Connect {...base} connected={false} state="none" serial="" devices={[]} />);
    fireEvent.click(screen.getByRole('button', { name: /Setup guide/i }));
    expect(screen.getByText('The full setup, in order')).toBeInTheDocument();
    expect(screen.getByText(/charge-only cables do not carry data/i)).toBeInTheDocument();
  });
});
