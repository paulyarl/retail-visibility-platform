'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useCustomerAuth } from '@/contexts/CustomerAuthContext';
import { CustomerSidebar } from '@/components/customer/CustomerSidebar';
import CrmCustomerAlertToastWatcher from '@/components/crm/CrmCustomerAlertToastWatcher';
import { Loader2 } from 'lucide-react';

export default function AccountLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { customer, isLoading, isAuthenticated } = useCustomerAuth();
  const router = useRouter();

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.push('/customerlogin?redirect=/account');
    }
  }, [isLoading, isAuthenticated, router]);

  if (isLoading) {
    return (
      <div className="vs-account-shell flex items-center justify-center min-h-screen">
        <Loader2 className="w-8 h-8 animate-spin motion-reduce:animate-none text-blue-600" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return null;
  }

  return (
    <div className="vs-account-shell flex min-h-screen bg-gray-50">
      <CrmCustomerAlertToastWatcher />
      <CustomerSidebar />
      <main className="flex-1 min-w-0 p-4 sm:p-8">
        {children}
      </main>
    </div>
  );
}
