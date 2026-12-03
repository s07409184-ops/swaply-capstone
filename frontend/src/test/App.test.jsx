import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { Pagination } from '../components/ProductCard';
import { LoginPage, SignupPage } from '../pages/AuthPages';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: null,
    wishlistIds: new Set(),
    unreadNotifs: 0,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    toggleWishlist: vi.fn()
  })
}));

describe('Swaply React Components', () => {
  it('renders Pagination and triggers page changes', () => {
    const onChange = vi.fn();
    render(<Pagination page={2} totalPages={4} onPageChange={onChange} />);
    expect(screen.getByText(/Page/i)).toBeInTheDocument();
    fireEvent.click(screen.getByText(/Next/i));
    expect(onChange).toHaveBeenCalledWith(3);
  });

  it('validates invalid email on LoginPage', async () => {
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    );
    fireEvent.change(screen.getByLabelText(/Email address/i), { target: { value: 'not-an-email' } });
    fireEvent.click(screen.getByRole('button', { name: /Login/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/valid email/i);
  });

  it('shows real-time mismatch warning on SignupPage', () => {
    render(
      <MemoryRouter>
        <SignupPage />
      </MemoryRouter>
    );
    fireEvent.change(screen.getByLabelText(/Password \(8\+ characters\)/i), { target: { value: 'Password123!' } });
    fireEvent.change(screen.getByLabelText(/Confirm password/i), { target: { value: 'Different123!' } });
    expect(screen.getByText(/Passwords do not match/i)).toBeInTheDocument();
  });

  it('blocks short password submission on SignupPage', async () => {
    render(
      <MemoryRouter>
        <SignupPage />
      </MemoryRouter>
    );
    fireEvent.change(screen.getByLabelText(/Full name/i), { target: { value: 'Mariam Ali' } });
    fireEvent.change(screen.getByLabelText(/Email address/i), { target: { value: 'mariam@test.com' } });
    fireEvent.change(screen.getByLabelText(/Password \(8\+ characters\)/i), { target: { value: '123' } });
    fireEvent.click(screen.getByRole('button', { name: /Create Account/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/at least 8 characters/i);
  });
});
