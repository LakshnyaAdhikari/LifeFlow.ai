import { NextResponse, NextRequest } from 'next/server';

// Routes that require authentication
const PROTECTED_ROUTES = [
    '/home',
    '/dashboard',
    '/profile',
    '/intake',
    '/situation',
    '/journey',
    '/guidance',
];

// Auth pages — logged-in users should be bounced away from these
const AUTH_ROUTES = [
    '/auth/login',
    '/auth/signup',
    '/auth/verify-otp',
];

export function middleware(request: NextRequest) {
    const token = request.cookies.get('access_token');
    const { pathname } = request.nextUrl;

    const isProtected = PROTECTED_ROUTES.some(route => pathname.startsWith(route));
    const isAuthPage = AUTH_ROUTES.some(route => pathname.startsWith(route));

    // No token + trying to access a protected page → redirect to landing
    if (!token && isProtected) {
        const url = request.nextUrl.clone();
        url.pathname = '/';
        return NextResponse.redirect(url);
    }

    // Has token + trying to access login/signup → redirect to home
    if (token && isAuthPage) {
        const url = request.nextUrl.clone();
        url.pathname = '/home';
        return NextResponse.redirect(url);
    }

    return NextResponse.next();
}

export const config = {
    matcher: [
        '/((?!api|_next/static|_next/image|favicon.ico).*)',
    ],
};
