import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BenchmarksTab } from '../components/BenchmarksTab';
import { __resetClientStateForTests, setForcedFixtures } from '../api/client';

describe('BenchmarksTab', () => {
  beforeEach(() => {
    __resetClientStateForTests();
    vi.restoreAllMocks();
    setForcedFixtures(true);
  });

  it('renders benchmark scorecard, cross-task matrix, and updates TCO on token tax toggle', async () => {
    render(<BenchmarksTab />);

    await waitFor(() => {
      expect(screen.getByText('Qwen2.5-3B RO-Quant Dynamic')).toBeInTheDocument();
    });

    expect(screen.getByText('Cross-Task Specialization Matrix')).toBeInTheDocument();
    expect(screen.getAllByText('ro_legal').length).toBeGreaterThanOrEqual(2);

    const cloudBefore = screen.getByTestId('tco-cloud-cost').textContent;
    expect(cloudBefore).toMatch(/MDL$/);

    const user = userEvent.setup();
    await user.click(screen.getByRole('checkbox', { name: /RO Token Tax/i }));
    const cloudAfter = screen.getByTestId('tco-cloud-cost').textContent;
    expect(cloudAfter).not.toBe(cloudBefore);

    // Toggle chart view
    await user.click(screen.getByRole('button', { name: /QA & Tool Accuracy/i }));
    expect(screen.getByRole('button', { name: /QA & Tool Accuracy/i })).toHaveClass('text-sky-300');

    // Sort scorecard by Tool Acc %
    await user.click(screen.getByRole('button', { name: /Tool Acc %/i }));
    expect(screen.getByText('Qwen2.5-3B RO-Quant Dynamic')).toBeInTheDocument();
  });
});
