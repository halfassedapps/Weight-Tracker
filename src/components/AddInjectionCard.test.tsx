import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { usePendingSurvey } from '../hooks/usePendingSurvey';
import { msToLocalDate } from '../lib/domain/csv';
import { AddInjectionCard } from './AddInjectionCard';

// Stands in for InjectionDayBanner, a sibling with its own usePendingSurvey.
function SaveSurvey() {
  const { savePendingSurvey } = usePendingSurvey();
  return (
    <button type="button" onClick={() => savePendingSurvey(msToLocalDate(Date.now()), { nausea: 2, hunger: 5, foodNoise: 7 })}>
      save survey
    </button>
  );
}

const sliderValues = () => screen.getAllByRole('slider').map((s) => (s as HTMLInputElement).value);

function renderCard() {
  localStorage.setItem('weight-tracker-gist-pat', 'test-token');
  const client = new QueryClient();
  client.setQueryData(['auth', 'pat'], 'test-token');
  render(
    <QueryClientProvider client={client}>
      <SaveSurvey />
      <AddInjectionCard />
    </QueryClientProvider>,
  );
}

afterEach(() => localStorage.clear());

it('pre-fills the sliders from a survey saved elsewhere before the form opens', () => {
  renderCard();
  fireEvent.click(screen.getByText('save survey'));
  fireEvent.click(screen.getByText('+ Log injection'));
  expect(sliderValues()).toEqual(['2', '5', '7']);
});

it('picks up a survey saved while the form is already open, without overriding touched sliders', () => {
  renderCard();
  fireEvent.click(screen.getByText('+ Log injection'));
  fireEvent.change(screen.getAllByRole('slider')[0], { target: { value: '9' } });
  fireEvent.click(screen.getByText('save survey'));
  expect(sliderValues()).toEqual(['9', '5', '7']);
});
