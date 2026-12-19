import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { extractMarkdownTable } from '../api';

describe('RoQuant single-page Material You app', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders TopBar, collapsible ConfigSidebar, and Side-by-Side Comparison workspace', () => {
    render(<App />);

    expect(screen.getByRole('heading', { name: 'RoQuant' })).toBeInTheDocument();
    expect(screen.getByText('Romanian-Aware Quantizer')).toBeInTheDocument();
    expect(screen.getByRole('complementary', { name: 'Configuration sidebar' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Side-by-Side Comparison' })).toBeInTheDocument();
    expect(screen.getByText('Idle')).toBeInTheDocument();
    const sidebar = screen.getByRole('complementary', { name: 'Configuration sidebar' });
    expect(within(sidebar).getByRole('button', { name: /Quantize & Load/i })).toBeInTheDocument();
  });

  it('collapses and expands the configuration sidebar', () => {
    render(<App />);

    const hideBtn = screen.getByRole('button', { name: /Hide configuration sidebar/i });
    fireEvent.click(hideBtn);
    expect(screen.queryByRole('complementary', { name: 'Configuration sidebar' })).not.toBeInTheDocument();

    const showBtn = screen.getByRole('button', { name: /Show configuration sidebar/i });
    fireEvent.click(showBtn);
    expect(screen.getByRole('complementary', { name: 'Configuration sidebar' })).toBeInTheDocument();
  });

  it('loads demo preset with metrics, structured HTML tables, RAG drawer, and Ready status', () => {
    render(<App />);

    const demoButtons = screen.getAllByRole('button', { name: /Load Demo Preset/i });
    fireEvent.click(demoButtons[0]);

    expect(screen.getByText('Ready')).toBeInTheDocument();
    expect(screen.getByText('Qwen2.5-7B-Instruct-F16.gguf')).toBeInTheDocument();
    expect(screen.getByText('Codul_Fiscal_RM_2026.pdf')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Quantization metrics comparison' })).toBeInTheDocument();

    // 3 output columns rendered with Markdown tables
    const outputRegion = screen.getByRole('region', { name: 'Model output columns' });
    const tables = within(outputRegion).getAllByRole('table');
    expect(tables.length).toBe(3);

    // Collapsible Sources used drawer
    const sourcesToggles = screen.getAllByRole('button', { name: /Sources used/i });
    expect(sourcesToggles.length).toBe(3);
    fireEvent.click(sourcesToggles[0]);
    expect(screen.getByText(/Codul Fiscal al RM, Art. 96/i)).toBeInTheDocument();
  });

  it('enforces 2 to 3 quantization level selections', () => {
    render(<App />);

    const fp16 = screen.getByRole('button', { name: 'FP16 Baseline' });
    const q8 = screen.getByRole('button', { name: 'Q8_0 High' });
    const q4 = screen.getByRole('button', { name: 'Q4_K_M Balanced' });
    const q2 = screen.getByRole('button', { name: 'Q2_K Ultra-Compact' });

    // Starts with 3 selected (FP16, Q4_K_M, Q2_K)
    expect(screen.getByText('3/3 selected')).toBeInTheDocument();

    // Cannot add 4th
    fireEvent.click(q8);
    expect(q8).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText(/maximum 3 niveluri/i)).toBeInTheDocument();

    // Deselect one -> 2 selected
    fireEvent.click(fp16);
    expect(fp16).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText('2/3 selected')).toBeInTheDocument();

    // Cannot drop below 2
    fireEvent.click(q4);
    expect(q4).toHaveAttribute('aria-pressed', 'true');
    expect(q2).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(/cel puțin 2 niveluri/i)).toBeInTheDocument();
  });

  it('adds and removes RAG URL sources and toggles grounding switch', async () => {
    render(<App />);

    const urlInput = screen.getByLabelText('RAG source URL');
    fireEvent.change(urlInput, { target: { value: 'https://www.legis.md/codul-fiscal' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add RAG URL' }));

    await waitFor(() => {
      expect(screen.getByText('www.legis.md/codul-fiscal')).toBeInTheDocument();
    });

    const ragSwitch = screen.getByRole('switch', { name: 'Enable RAG grounding' });
    expect(ragSwitch).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(ragSwitch);
    expect(ragSwitch).toHaveAttribute('aria-checked', 'false');

    fireEvent.click(screen.getByRole('button', { name: /Remove source www.legis.md\/codul-fiscal/i }));
    expect(screen.queryByText('www.legis.md/codul-fiscal')).not.toBeInTheDocument();
  });

  it('triggers per-card Word/Excel exports and global TopBar export menu with toast feedback', async () => {
    const createObjectURLMock = vi.fn(() => 'blob:roquant-mock');
    const revokeObjectURLMock = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: createObjectURLMock,
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: revokeObjectURLMock,
    });
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    render(<App />);
    fireEvent.click(screen.getAllByRole('button', { name: /Load Demo Preset/i })[0]);

    // Per-card Word export
    fireEvent.click(screen.getAllByRole('button', { name: /Save as Word \(\.docx\)/i })[0]);
    await waitFor(() => {
      expect(screen.getByText(/Saved roquant-fp16-raport\.docx/i)).toBeInTheDocument();
    });

    // Per-card Excel export
    fireEvent.click(screen.getAllByRole('button', { name: /Export to Excel \(\.xlsx\)/i })[0]);
    await waitFor(() => {
      expect(screen.getByText(/Exported roquant-fp16-date\.xlsx/i)).toBeInTheDocument();
    });

    // Global TopBar Export dropdown
    fireEvent.click(screen.getByRole('button', { name: /^Export$/i }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Download Excel \(\.xlsx\)/i }));
    await waitFor(() => {
      expect(screen.getByText(/Downloaded roquant-comparatie-date\.xlsx/i)).toBeInTheDocument();
    });

    expect(createObjectURLMock).toHaveBeenCalledTimes(3);
    expect(clickSpy).toHaveBeenCalledTimes(3);
  });

  it('streams Romanian responses when submitting a custom prompt', async () => {
    render(<App />);

    const input = screen.getByLabelText('Shared Romanian prompt');
    fireEvent.change(input, { target: { value: 'Explică pe scurt procedura pentru SRL în RM' } });
    fireEvent.click(screen.getByRole('button', { name: 'Run comparison prompt' }));

    await waitFor(
      () => {
        expect(screen.getAllByText(/SRL/i).length).toBeGreaterThanOrEqual(2);
        expect(screen.getByText(/Înregistrarea unui SRL/i)).toBeInTheDocument();
      },
      { timeout: 3000 },
    );
  });

  it('parses Markdown tables cleanly for Excel export', () => {
    const sample = `### Header\n\n| Taxa | Cota |\n| --- | --- |\n| TVA | 20% |\n| CAS | 24% |`;
    expect(extractMarkdownTable(sample)).toEqual([
      ['Taxa', 'Cota'],
      ['TVA', '20%'],
      ['CAS', '24%'],
    ]);
  });
});
