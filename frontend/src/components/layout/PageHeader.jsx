import React from 'react';
import { Breadcrumb, BreadcrumbItem } from 'flowbite-react';
import { Home } from 'lucide-react';
import { Link } from 'react-router-dom';

export default function PageHeader({ title, description, children, dashboard = false, breadcrumb = title }) {
  return (
    <header className="space-y-3">
      {!dashboard && (
        <Breadcrumb aria-label="Breadcrumb">
          <BreadcrumbItem>
            <Link to="/dashboard" className="flex items-center gap-2 rounded text-gray-700 hover:text-blue-700">
              <Home size={15} aria-hidden="true" />
              Dashboard
            </Link>
          </BreadcrumbItem>
          <BreadcrumbItem aria-current="page">{breadcrumb}</BreadcrumbItem>
        </Breadcrumb>
      )}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="[overflow-wrap:anywhere] text-2xl font-bold tracking-tight text-gray-900 sm:text-3xl">{title}</h1>
          {description && <p className="mt-1 text-sm text-gray-600">{description}</p>}
        </div>
        {children}
      </div>
    </header>
  );
}
