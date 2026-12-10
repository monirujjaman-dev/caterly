import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../App';
import { api, installTestClient } from '../../api/client';
import { PERSONAS, SEED_IDS as S } from '../../mock/seed';

/* Catering admin portal: the UI renders the server's decisions about terms, readiness and users. */

async function click(el: Element) {
  await act(async () => {
    fireEvent.click(el);
    await Promise.resolve();
  });
}

function type(el: Element, value: string) {
  fireEvent.change(el, { target: { value } });
}

beforeEach(() => {
  installTestClient();
  window.location.hash = '';
});

describe('catering admin portal', () => {
  it('lists corporate accounts with their active services and employees', async () => {
    window.location.hash = '/setup';
    render(<App initialPersona="cateringAdmin" />);
    const table = await screen.findByRole('table', { name: 'Corporate accounts' });
    expect(within(table).getByRole('link', { name: 'Nodi Software Ltd' })).toBeInTheDocument();
    expect(within(table).getByRole('link', { name: 'Padma Knitwear Ltd' })).toBeInTheDocument();
  });

  it('CMD-009: changing terms schedules a new version and keeps the current one in force', async () => {
    window.location.hash = `/setup/agreement?id=${S.agreementNodi}`;
    render(<App initialPersona="cateringAdmin" />);
    await click(await screen.findByRole('button', { name: 'Change terms' }));
    const dialog = screen.getByRole('dialog', { name: 'Change terms' });
    type(within(dialog).getByLabelText('In force from'), '2026-12-01');
    type(within(dialog).getByLabelText('Company allowance per meal (BDT)'), '100');
    type(within(dialog).getByLabelText('Reason'), 'Renewal for 2027');
    await click(within(dialog).getByRole('button', { name: 'Schedule new terms' }));
    const history = await screen.findByRole('list', { name: 'Terms history' });
    expect(await within(history).findByText(/Version 2/)).toBeInTheDocument();
    expect(within(history).getByText(/Scheduled/)).toBeInTheDocument();
    expect(within(history).getByText(/In force/)).toBeInTheDocument();
  });

  it('CMD-009: a terms change dated today shows the server rejection', async () => {
    window.location.hash = `/setup/agreement?id=${S.agreementNodi}`;
    render(<App initialPersona="cateringAdmin" />);
    await click(await screen.findByRole('button', { name: 'Change terms' }));
    const dialog = screen.getByRole('dialog', { name: 'Change terms' });
    type(within(dialog).getByLabelText('In force from'), '2026-11-29');
    type(within(dialog).getByLabelText('Reason'), 'x');
    await click(within(dialog).getByRole('button', { name: 'Schedule new terms' }));
    expect(await within(dialog).findByText(/must start after today/)).toBeInTheDocument();
  });

  it('CMD-008: a draft service shows what is missing before it can be activated', async () => {
    const admin = PERSONAS.cateringAdmin;
    const acc = api.server.addAccount(admin, { name: 'Meghna Logistics Ltd', idempotencyKey: 'a' });
    if (!acc.ok) throw new Error(acc.message);
    const loc = api.server.addLocation(admin, { accountId: acc.value.id, name: 'Tongi Depot', address: 'Tongi, Gazipur', idempotencyKey: 'b' });
    if (!loc.ok) throw new Error(loc.message);
    const ag = api.server.createAgreement(admin, { accountId: acc.value.id, reference: 'SA-2026-021', name: 'Depot lunch', effectiveFrom: '2026-12-01', paymentModel: 'CompanyFunded', billingFrequency: 'Monthly', billingBasis: 'FinalizedQuantity', idempotencyKey: 'c' });
    if (!ag.ok) throw new Error(ag.message);
    const svc = api.server.createService(admin, { agreementId: ag.value.id, name: 'Depot lunch', locationId: loc.value.id, operatingDays: [0, 1, 2, 3, 4], periods: [{ mealPeriod: 'lunch', cutoff: { dayOffset: 0, time: '10:00' }, window: { from: '13:00', to: '14:00' } }], idempotencyKey: 'd' });
    if (!svc.ok) throw new Error(svc.message);
    window.location.hash = `/setup/service?id=${svc.value.id}`;
    render(<App initialPersona="cateringAdmin" />);
    const checklist = await screen.findByRole('list', { name: 'Ready to activate' });
    expect(within(checklist).getByText(/Add a contact person/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Activate service' })).toBeDisabled();
  });

  it('CMD-014: inviting a corporate admin requires their permitted locations', async () => {
    window.location.hash = '/setup/users';
    render(<App initialPersona="cateringAdmin" />);
    await click(await screen.findByRole('button', { name: 'Invite user' }));
    const dialog = screen.getByRole('dialog', { name: 'Invite user' });
    type(within(dialog).getByLabelText('Full name'), 'Sabina Yasmin');
    type(within(dialog).getByLabelText('Mobile number'), '01811223344');
    type(within(dialog).getByLabelText('Role'), 'corporateAdmin');
    await click(within(dialog).getByRole('button', { name: 'Send invitation' }));
    expect(await within(dialog).findByText('Choose at least one permitted location.')).toBeInTheDocument();
  });

  it('other roles cannot open the setup pages', async () => {
    window.location.hash = '/setup';
    render(<App initialPersona="operator" />);
    expect(await screen.findByText("You don't have access to this page")).toBeInTheDocument();
  });
});
