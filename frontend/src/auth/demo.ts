/** Demo credentials suggested on the login page when the API is mocked (any pair works). */
export const demoCredentials = { email: 'paola@studio.it', password: 'demo1234' } as const

export const apiMocksEnabled = import.meta.env.VITE_API_MOCKS === 'true'
