import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from './App';
import { api, installTestClient } from './api/client';
import { dhakaInstant } from './lib/time';
import { DEMO } from './mock/seed';
import { must } from './lib/util';

/*
 * Flow tests through the real UI and the mock API (the network boundary). They prove the UI
 * renders the server's decisions: confirmation, locked cutoff, finalization, errors, scope.
 */

/** Clicks through the DOM event path (no user-event dependency in this project). */
const userEvent = {
  setup: () => ({
    click: async (el: Element) => {
      await act(async () => {
        fireEvent.click(el);
        await Promise.resolve();
      });
    },
  }),
};

function go(path: string) {
  window.location.hash = path;
}

beforeEach(() => {
  installTestClient();
  window.location.hash = '';
});

describe('role chooser', () => {
  it('offers every demo role when no one is signed in', () => {
    render(<App initialPersona={null} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Choose a role to explore' })).toBeInTheDocument();
    for (const title of ['Employee', 'Corporate admin', 'Catering operator', 'Kitchen and dispatch', 'Finance']) {
      expect(screen.getByRole('button', { name: new RegExp(`^${title}`) })).toBeInTheDocument();
    }
  });
});

describe('employee meal calendar', () => {
  it('CMD-034: selecting lunch before cutoff shows an in-place confirmation with the absolute cutoff', async () => {
    const user = userEvent.setup();
    go('/me');
    render(<App initialPersona="employee" />);
    const lunch = await screen.findByRole('article', { name: 'Lunch' });
    expect(within(lunch).getByText(/Order by/)).toHaveTextContent('Order by 10:00 AM, Sun 29 Nov');
    await user.click(within(lunch).getByRole('radio', { name: /Vegetable khichuri with egg/ }));
    await user.click(within(lunch).getByRole('button', { name: 'Save selection' }));
    expect(await within(lunch).findByText(/Saved\. Vegetable khichuri with egg for lunch, Sun 29 Nov/)).toBeInTheDocument();
  });

  it('shows the employee and company shares the server returns', async () => {
    go('/me');
    render(<App initialPersona="employee" />);
    const lunch = await screen.findByRole('article', { name: 'Lunch' });
    const option = within(lunch).getByRole('radio', { name: /Chicken biryani/ }).closest('label');
    expect(option).toHaveTextContent(/You pay\s*BDT\s*100\.00/);
    expect(option).toHaveTextContent(/Company pays\s*BDT\s*120\.00/);
  });

  it('CMD-038: after cutoff the meal is locked and offers no way to change it', async () => {
    api.setNow(dhakaInstant(DEMO.date, '10:00'));
    go('/me');
    render(<App initialPersona="employee" />);
    const lunch = await screen.findByRole('article', { name: 'Lunch' });
    expect(within(lunch).getByText('Locked, cutoff passed')).toBeInTheDocument();
    expect(within(lunch).queryByRole('radio')).not.toBeInTheDocument();
    expect(within(lunch).queryByRole('button', { name: /selection/ })).not.toBeInTheDocument();
  });

  it('shows the server error when cutoff passes between loading and saving', async () => {
    const user = userEvent.setup();
    go('/me');
    render(<App initialPersona="employee" />);
    const lunch = await screen.findByRole('article', { name: 'Lunch' });
    await user.click(within(lunch).getByRole('radio', { name: /Rui fish curry/ }));
    // The clock moves past cutoff without the page re-rendering the choice away.
    act(() => { api.server.setNow(dhakaInstant(DEMO.date, '10:00')); });
    await user.click(within(lunch).getByRole('button', { name: 'Save selection' }));
    expect(await within(lunch).findByText('Cutoff has passed')).toBeInTheDocument();
  });

  it('shows a retryable error when the calendar cannot load', async () => {
    const user = userEvent.setup();
    api.failNextRequest();
    go('/me');
    render(<App initialPersona="employee" />);
    expect(await screen.findAllByText("Couldn't load this")).not.toHaveLength(0);
    await user.click(must(screen.getAllByRole('button', { name: 'Try again' })[0]));
    expect(await screen.findByRole('article', { name: 'Lunch' })).toBeInTheDocument();
  });
});

describe('catering operator service day', () => {
  it('lists meal periods in cutoff order with the locked one needing finalization', async () => {
    go('/ops');
    render(<App initialPersona="operator" />);
    const list = await screen.findByRole('region', { name: 'Meal periods' });
    const rows = within(list).getAllByRole('button');
    expect(rows[0]).toHaveTextContent('Breakfast · Tejgaon Plant');
    expect(rows[1]).toHaveTextContent('Lunch · Tejgaon Plant');
    expect(rows[1]).toHaveTextContent('Locked, not finalized');
  });

  it('CMD-040 / §3.7: finalizing a default-meal period assigns meals automatically and fills the ladder', async () => {
    const user = userEvent.setup();
    go('/ops?slot=slot-tejgaon-lunch');
    render(<App initialPersona="operator" />);
    await user.click(await screen.findByRole('button', { name: 'Finalize lunch' }));
    const dialog = screen.getByRole('dialog', { name: 'Finalize lunch for Tejgaon Plant?' });
    expect(dialog).toHaveTextContent('assigned Vegetable khichuri with egg automatically');
    await user.click(within(dialog).getByRole('button', { name: 'Finalize lunch' }));
    const detail = await screen.findByRole('region', { name: 'Meal period detail' });
    expect(await within(detail).findByText(/Snapshot v1, finalized/)).toBeInTheDocument();
    const ladder = within(detail).getByRole('list', { name: 'Quantities' });
    expect(within(ladder).getByText(/automatic/)).toBeInTheDocument();
  });

  it('before cutoff, finalization is not offered and the reason is stated', async () => {
    go('/ops?slot=slot-banani-lunch');
    render(<App initialPersona="operator" />);
    expect(await screen.findByText(/Finalization opens at cutoff/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Finalize/ })).not.toBeInTheDocument();
  });
});

describe('access', () => {
  it('CMD-014: a corporate admin cannot open the catering service day', async () => {
    go('/ops');
    render(<App initialPersona="corporateAdmin" />);
    expect(await screen.findByText("You don't have access to this page")).toBeInTheDocument();
  });

  it('a corporate admin sees only their own account', async () => {
    go('/admin');
    render(<App initialPersona="corporateAdmin" />);
    const completion = await screen.findByRole('list', { name: 'Selection completion' });
    expect(completion).not.toHaveTextContent('Tejgaon');
    expect(completion).toHaveTextContent('Banani HQ');
  });
});

describe('navigation', () => {
  it('marks only the page you are on as current, not its parent section', async () => {
    go('/admin/employees');
    render(<App initialPersona="corporateAdmin" />);
    await screen.findByRole('heading', { level: 1, name: 'Employees' });
    const nav = screen.getByRole('navigation', { name: 'Main' });
    const current = within(nav).getAllByRole('link').filter((a) => a.getAttribute('aria-current') === 'page');
    expect(current.map((a) => a.textContent)).toEqual(['Employees']);
  });
});
