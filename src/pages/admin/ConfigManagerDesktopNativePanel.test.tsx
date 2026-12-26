import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ConfigManagerDesktopNativePanel from './ConfigManagerDesktopNativePanel';

const fetchMock = vi.fn();

beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { value: vi.fn(), configurable: true });
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input).endsWith('/api/admin/ios-wiiu-lease')) {
      return new Response(JSON.stringify({ enabled: false, coreId: 'cemu', format: 'wua', distribution: 'sideload' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    const systemId = String(input).split('/').at(-1) as 'ps2' | 'ps3' | 'xbox' | 'xbox360' | 'wiiu' | 'vita' | 'switch' | 'gamecube' | 'wii' | 'psp' | '3ds' | 'nes';
    const settings = {
      ps2: { resolutionScale: '3x', aspectRatio: '16:9', widescreenPatches: true, blendingAccuracy: 'high', fastBoot: true },
      ps3: { resolutionScale: '100', aspectRatio: '16:9', vsync: false },
      xbox: { resolutionScale: '1x', displayAspect: 'auto', vsync: true },
      xbox360: { renderer: 'any', resolutionScale: '1', vsync: 'on' },
      wiiu: { graphicsApi: 'vulkan', vsync: 'default', fullscreenScaling: 'keep-aspect', asyncShaderCompile: true },
      vita: { renderer: 'vulkan', resolutionMultiplier: '1', vsync: true },
      switch: { graphicsApi: 'vulkan', resolutionScale: '1', aspectRatio: 'default', vsync: 'default' },
      gamecube: { vsync: 'default' },
      wii: { vsync: 'default' },
      psp: { vsync: 'default' },
      '3ds': { vsync: 'default' },
      nes: { vsync: 'default' },
    }[systemId];
    return new Response(JSON.stringify({ success: true, settings: { ...settings, ...(init?.body ? JSON.parse(String(init.body)) : {}) } }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  });
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  delete (HTMLElement.prototype as { scrollIntoView?: unknown }).scrollIntoView;
});

describe('desktop system configs', () => {
  it('shows PS3 native display defaults and saves only the changed field', async () => {
    render(<ConfigManagerDesktopNativePanel systemId="ps3" />);
    expect(screen.getByText(/Installed-provider application is verified separately/)).toBeVisible();
    expect(await screen.findByRole('combobox', { name: 'Resolution scale' })).toBeVisible();
    expect(screen.getByRole('combobox', { name: 'Aspect ratio' })).toBeVisible();
    expect(screen.getByRole('switch', { name: 'VSync' })).toBeVisible();
    fireEvent.click(screen.getByText('Advanced details'));
    expect(screen.getByRole('combobox', { name: 'Anisotropic filtering' })).toBeVisible();
    expect(screen.getByRole('combobox', { name: 'Write color buffers' })).toBeVisible();
    fireEvent.click(screen.getByRole('switch', { name: 'VSync' }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith('/api/admin/settings/desktop-native/ps3', expect.objectContaining({
        method: 'PATCH', body: JSON.stringify({ vsync: true }),
      }));
      expect(screen.getByRole('switch', { name: 'VSync' })).toHaveAttribute('data-state', 'checked');
    });
  });

  it('shows Xbox-specific display aspect without changing PS3 options', async () => {
    render(<ConfigManagerDesktopNativePanel systemId="xbox" />);
    expect(await screen.findByRole('combobox', { name: 'Display aspect' })).toBeVisible();
    expect(screen.queryByRole('combobox', { name: 'Aspect ratio' })).not.toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'VSync' })).toBeVisible();
    fireEvent.click(screen.getByText('Advanced details'));
    expect(screen.getByRole('combobox', { name: 'Display fit' })).toBeVisible();
    expect(screen.getByRole('combobox', { name: 'Volume limit' })).toBeVisible();
  });

  it('shows Xbox 360 VSync and saves only that preference', async () => {
    render(<ConfigManagerDesktopNativePanel systemId="xbox360" />);
    const vsync = await screen.findByRole('combobox', { name: 'VSync' });
    expect(vsync).toHaveTextContent('On');
    fireEvent.click(vsync);
    fireEvent.click(await screen.findByRole('option', { name: 'Off' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/admin/settings/desktop-native/xbox360', expect.objectContaining({
      method: 'PATCH', body: JSON.stringify({ vsync: 'off' }),
    })));
  });

  it('keeps PS2 widescreen and boot controls', async () => {
    render(<ConfigManagerDesktopNativePanel systemId="ps2" />);
    expect(await screen.findByRole('switch', { name: 'Widescreen patches' })).toBeVisible();
    expect(screen.getByRole('combobox', { name: 'VSync' })).toBeVisible();
    fireEvent.click(screen.getByText('Advanced details'));
    expect(screen.getByRole('switch', { name: 'Fast boot' })).toBeVisible();
    expect(screen.getByRole('combobox', { name: 'Anisotropic filtering' })).toBeVisible();
  });

  it('shows Wii U native graphics controls without pretending to set game resolution', async () => {
    render(<ConfigManagerDesktopNativePanel systemId="wiiu" />);
    expect(await screen.findByRole('combobox', { name: 'Graphics API' })).toBeVisible();
    expect(await screen.findByText('Off')).toBeVisible();
    expect(screen.getByText('iOS Wii U sideload')).toBeVisible();
    expect(screen.getByRole('combobox', { name: 'VSync' })).toBeVisible();
    expect(screen.queryByRole('combobox', { name: 'Resolution scale' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('Advanced details'));
    expect(screen.getByRole('combobox', { name: 'Fullscreen fit' })).toBeVisible();
    expect(screen.getByRole('switch', { name: 'Asynchronous shader compilation' })).toBeVisible();
  });

  it('shows Vita resolution and renderer without mixing in console settings', async () => {
    render(<ConfigManagerDesktopNativePanel systemId="vita" />);
    expect(await screen.findByRole('combobox', { name: 'Resolution multiplier' })).toBeVisible();
    expect(screen.getByRole('switch', { name: 'VSync' })).toBeVisible();
    expect(screen.queryByRole('combobox', { name: 'Graphics API' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('Advanced details'));
    expect(screen.getByRole('combobox', { name: 'Renderer' })).toBeVisible();
  });

  it('shows Switch preferences as unqualified and saves only the chosen field', async () => {
    render(<ConfigManagerDesktopNativePanel systemId="switch" />);
    expect(await screen.findByRole('combobox', { name: 'Graphics API' })).toBeVisible();
    expect(screen.getByRole('combobox', { name: 'Resolution scale' })).toBeVisible();
    expect(screen.getByRole('combobox', { name: 'Aspect ratio' })).toBeVisible();
    expect(screen.getByText(/not yet qualified/i)).toBeVisible();
    const vsync = screen.getByRole('combobox', { name: 'VSync' });
    fireEvent.click(vsync);
    fireEvent.click(await screen.findByRole('option', { name: 'Off' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/admin/settings/desktop-native/switch', expect.objectContaining({
      method: 'PATCH', body: JSON.stringify({ vsync: 'off' }),
    })));
  });

  it.each(['gamecube', 'wii', 'psp', '3ds', 'nes'])('saves %s VSync independently', async (systemId) => {
    render(<ConfigManagerDesktopNativePanel systemId={systemId} />);
    const vsync = await screen.findByRole('combobox', { name: 'VSync' });
    expect(vsync).toHaveTextContent('Emulator default');
    fireEvent.click(vsync);
    fireEvent.click(await screen.findByRole('option', { name: 'On' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(`/api/admin/settings/desktop-native/${systemId}`, expect.objectContaining({
      method: 'PATCH', body: JSON.stringify({ vsync: 'on' }),
    })));
  });

  it.each(['gamecube', 'wii'])('offers %s resolution and MSAA without changing another system', async (systemId) => {
    render(<ConfigManagerDesktopNativePanel systemId={systemId} />);
    const resolution = await screen.findByRole('combobox', { name: 'Internal resolution' });
    expect(screen.getByRole('combobox', { name: 'Anti-aliasing' })).toBeVisible();
    fireEvent.click(resolution);
    fireEvent.click(await screen.findByRole('option', { name: '3x' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(`/api/admin/settings/desktop-native/${systemId}`, expect.objectContaining({
      method: 'PATCH', body: JSON.stringify({ resolutionScale: '3' }),
    })));
  });

  it('offers PSP rendering resolution and MSAA', async () => {
    render(<ConfigManagerDesktopNativePanel systemId="psp" />);
    expect(await screen.findByRole('combobox', { name: 'Rendering resolution' })).toBeVisible();
    const antiAliasing = screen.getByRole('combobox', { name: 'Anti-aliasing' });
    fireEvent.click(antiAliasing);
    fireEvent.click(await screen.findByRole('option', { name: '4x MSAA' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/admin/settings/desktop-native/psp', expect.objectContaining({
      method: 'PATCH', body: JSON.stringify({ antiAliasing: '2' }),
    })));
  });

  it('offers 3DS resolution without unsupported anti-aliasing controls', async () => {
    render(<ConfigManagerDesktopNativePanel systemId="3ds" />);
    expect(await screen.findByRole('combobox', { name: 'Internal resolution' })).toBeVisible();
    expect(screen.queryByRole('combobox', { name: 'Anti-aliasing' })).not.toBeInTheDocument();
  });
});
