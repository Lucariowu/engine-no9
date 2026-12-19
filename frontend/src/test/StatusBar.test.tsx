import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StatusBar } from '../components/StatusBar';
import { Footer } from '../components/Footer';
import { __resetClientStateForTests } from '../api/client';

describe('StatusBar', () => {
  beforeEach(() => {
    __resetClientStateForTests();
    vi.restoreAllMocks();
  });

  it('renders AIR-GAPPED OFFLINE pill and hardware telemetry when offline_mode is true', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        status: 'ok',
        hardware: {
          cpu_name: 'AMD Ryzen 7 7840U',
          ram_total_gb: 16.0,
          ram_used_gb: 6.4,
          cpu_percent: 15.2,
          gpu_device: null,
          offline_mode: true,
        },
        llama_cpp_ready: true,
        models_count: 4,
      }),
    } as Response);

    const onSelectTab = vi.fn();
    render(<StatusBar activeTab="arena" onSelectTab={onSelectTab} />);

    await waitFor(() => {
      expect(screen.getByTestId('network-mode-pill')).toHaveTextContent('AIR-GAPPED OFFLINE');
    });
    expect(screen.getByText(/6\.4\/16\.0 GB/)).toBeInTheDocument();
    expect(screen.getByText('CPU-ONLY')).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByRole('tab', { name: /1\. Quantize & Compile/i }));
    expect(onSelectTab).toHaveBeenCalledWith('compiler');
  });

  it('renders ONLINE (HF READY) pill when offline_mode is false', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        status: 'ok',
        hardware: {
          cpu_name: 'Intel i7-13700H',
          ram_total_gb: 32.0,
          ram_used_gb: 12.0,
          cpu_percent: 28.0,
          gpu_device: 'RTX 4070',
          offline_mode: false,
        },
        llama_cpp_ready: true,
        models_count: 5,
      }),
    } as Response);

    render(<StatusBar activeTab="lab" onSelectTab={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByTestId('network-mode-pill')).toHaveTextContent('ONLINE (HF READY)');
    });
    expect(screen.getByText('RTX 4070')).toBeInTheDocument();
  });

  it('Footer toggles between LIVE and DEMO FIXTURES explicitly', async () => {
    render(<Footer />);
    const toggle = screen.getByTestId('backend-mode-toggle');
    expect(toggle).toHaveTextContent('Backend: LIVE');

    const user = userEvent.setup();
    await user.click(toggle);
    expect(toggle).toHaveTextContent('Backend: DEMO FIXTURES');

    await user.click(toggle);
    expect(toggle).toHaveTextContent('Backend: LIVE');
  });
});
