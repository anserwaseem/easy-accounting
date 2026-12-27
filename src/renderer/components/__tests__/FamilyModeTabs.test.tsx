/**
 * @jest-environment jsdom
 *
 * Single/Combined is a shared report mode. Both labels stay visible so the
 * two reports cannot drift back to different controls.
 */
import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { FamilyModeTabs } from '../FamilyModeTabs';

const Harness = () => {
  const [familyMode, setFamilyMode] = useState(false);
  return (
    <FamilyModeTabs
      familyMode={familyMode}
      onFamilyModeChange={setFamilyMode}
      label="Bills aging mode"
    />
  );
};

describe('FamilyModeTabs', () => {
  it('shows both modes and selects Combined on click', () => {
    render(<Harness />);

    expect(screen.getByRole('button', { name: 'Single' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: 'Combined' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Combined' }));

    expect(screen.getByRole('button', { name: 'Combined' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: 'Single' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });
});
