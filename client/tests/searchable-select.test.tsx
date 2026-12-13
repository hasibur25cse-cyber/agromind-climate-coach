import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DistrictSelect,
  SearchableSelect,
  UpazilaSelect,
} from '@/components/common/SearchableSelect';
import { changeAppLanguage } from '@/i18n';

vi.mock('@/api/hooks', () => ({
  useDistricts: () => ({
    isLoading: false,
    data: {
      districts: [
        {
          division: 'Dhaka',
          district: 'Dhaka',
          districtBn: 'ঢাকা',
          coordinates: { latitude: 23.81, longitude: 90.41 },
          upazilas: [
            { name: 'Savar', nameBn: 'সাভার' },
            { name: 'Dhamrai', nameBn: 'ধামরাই' },
          ],
        },
        {
          division: 'Khulna',
          district: 'Khulna',
          districtBn: 'খুলনা',
          coordinates: { latitude: 22.85, longitude: 89.55 },
          upazilas: [{ name: 'Dumuria', nameBn: 'ডুমুরিয়া' }],
        },
      ],
    },
  }),
}));

function DistrictHarness({ allowAll = false }: { allowAll?: boolean }) {
  const [district, setDistrict] = useState('');
  const [upazila, setUpazila] = useState('');
  return (
    <>
      <label htmlFor="district">District</label>
      <DistrictSelect id="district" value={district} onChange={setDistrict} allowAll={allowAll} />
      <label htmlFor="upazila">Upazila</label>
      <UpazilaSelect id="upazila" district={district} value={upazila} onChange={setUpazila} />
      <p data-testid="value">{`${district}|${upazila}`}</p>
    </>
  );
}

describe('SearchableSelect (issue 28)', () => {
  beforeEach(async () => {
    await changeAppLanguage('en');
  });

  it('filters by typing, selects with keyboard, and clears', async () => {
    const user = userEvent.setup();
    render(<DistrictHarness />);
    const input = screen.getByLabelText('District');

    await user.type(input, 'khu');
    expect(await screen.findByRole('option', { name: 'Khulna' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Dhaka' })).not.toBeInTheDocument();

    await user.keyboard('{Enter}');
    expect(screen.getByTestId('value')).toHaveTextContent('Khulna|');
    expect(input).toHaveValue('Khulna');

    await user.click(screen.getByRole('button', { name: 'Clear selection' }));
    expect(screen.getByTestId('value')).toHaveTextContent('|');
    expect(input).toHaveValue('');
  });

  it('arrow keys move the highlight and Escape closes without changing value', async () => {
    const user = userEvent.setup();
    render(<DistrictHarness />);
    const input = screen.getByLabelText('District');

    await user.click(input);
    expect(await screen.findByRole('option', { name: 'Dhaka' })).toBeInTheDocument();
    await user.keyboard('{ArrowDown}{Enter}');
    // Options are sorted by displayed name: Dhaka first, Khulna second.
    expect(screen.getByTestId('value')).toHaveTextContent('Khulna|');

    await user.click(input);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(screen.getByTestId('value')).toHaveTextContent('Khulna|');
  });

  it('shows a no-results row for an unmatched search', async () => {
    const user = userEvent.setup();
    render(<DistrictHarness />);
    await user.type(screen.getByLabelText('District'), 'zzzz');
    expect(await screen.findByText('No results found')).toBeInTheDocument();
  });

  it('allowAll offers an all-districts row that resets to empty', async () => {
    const user = userEvent.setup();
    render(<DistrictHarness allowAll />);
    const input = screen.getByLabelText('District');
    await user.click(input);
    await user.click(await screen.findByRole('option', { name: 'Dhaka' }));
    expect(screen.getByTestId('value')).toHaveTextContent('Dhaka|');

    await user.click(input);
    await user.click(await screen.findByRole('option', { name: 'All districts' }));
    expect(screen.getByTestId('value')).toHaveTextContent('|');
  });

  it('Bangla UI: labels are Bangla, English typing still filters, value stays canonical', async () => {
    await changeAppLanguage('bn');
    const user = userEvent.setup();
    render(<DistrictHarness />);
    const input = screen.getByLabelText('District');

    await user.type(input, 'dha');
    await user.click(await screen.findByRole('option', { name: 'ঢাকা' }));
    expect(screen.getByTestId('value')).toHaveTextContent('Dhaka|');
    expect(input).toHaveValue('ঢাকা');

    // Upazila list depends on the chosen district only.
    const upazila = screen.getByLabelText('Upazila');
    await user.type(upazila, 'sav');
    await user.click(await screen.findByRole('option', { name: 'সাভার' }));
    expect(screen.getByTestId('value')).toHaveTextContent('Dhaka|Savar');
    expect(upazila).toHaveValue('সাভার');
  });

  it('upazila is disabled until a district is chosen', () => {
    render(<DistrictHarness />);
    expect(screen.getByLabelText('Upazila')).toBeDisabled();
  });

  it('allowCustom keeps free text while still offering suggestions', async () => {
    const user = userEvent.setup();
    function Harness() {
      const [value, setValue] = useState('');
      return (
        <>
          <label htmlFor="crop">Crop</label>
          <SearchableSelect
            id="crop"
            value={value}
            onChange={setValue}
            allowCustom
            options={[
              { value: 'ধান', label: 'ধান', searchText: 'Rice ধান' },
              { value: 'গম', label: 'গম', searchText: 'Wheat গম' },
            ]}
          />
          <p data-testid="crop-value">{value}</p>
        </>
      );
    }
    render(<Harness />);
    const input = screen.getByLabelText('Crop');
    await user.type(input, 'whe');
    await user.click(await screen.findByRole('option', { name: 'গম' }));
    expect(screen.getByTestId('crop-value')).toHaveTextContent('গম');

    await user.clear(input);
    await user.type(input, 'নিজের ফসল');
    expect(screen.getByTestId('crop-value')).toHaveTextContent('নিজের ফসল');
  });
});
