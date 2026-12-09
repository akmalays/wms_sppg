import React, { useId } from 'react';

/**
 * Pola arsir titik-titik hitam berbasis <svg> foreground.
 * Tidak seperti CSS background-image/background-color yang sering diabaikan browser saat opsi
 * "Background graphics" mati, elemen <svg> selalu ikut tercetak tajam di kertas hitam-putih maupun PDF.
 */
export const DotPatternOverlay: React.FC<{ variant?: 'default' | 'accent' }> = ({ variant = 'default' }) => {
  const rawId = useId();
  // Hapus karakter ":" dari React useId() agar url(#id) valid di semua mesin cetak PDF/SVG.
  const id = `dot-${variant}-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const isAccent = variant === 'accent';
  return (
    <svg
      aria-hidden="true"
      width="100%"
      height="100%"
      className="block absolute inset-0 w-full h-full pointer-events-none select-none"
      style={{ zIndex: 0 }}
    >
      <defs>
        {isAccent ? (
          <pattern id={id} width="5" height="5" patternUnits="userSpaceOnUse">
            <path d="M0 5 L5 0 M-1 1 L1 -1 M4 6 L6 4" stroke="#475569" strokeWidth="0.65" />
          </pattern>
        ) : (
          <pattern id={id} width="5" height="5" patternUnits="userSpaceOnUse">
            <circle cx="1.25" cy="1.25" r="0.6" fill="#334155" />
            <circle cx="3.75" cy="3.75" r="0.6" fill="#334155" />
          </pattern>
        )}
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
};

export const DotTh: React.FC<React.ThHTMLAttributes<HTMLTableCellElement> & { variant?: 'default' | 'accent' }> = ({
  className = '',
  variant = 'default',
  children,
  ...rest
}) => (
  <th {...rest} className={`relative overflow-hidden text-slate-900 font-semibold ${className}`}>
    <DotPatternOverlay variant={variant} />
    <span className="relative z-10">{children}</span>
  </th>
);

export const DotTd: React.FC<React.TdHTMLAttributes<HTMLTableCellElement>> = ({
  className = '',
  children,
  ...rest
}) => (
  <td {...rest} className={`relative overflow-hidden text-slate-900 ${className}`}>
    <DotPatternOverlay />
    {children !== undefined && children !== null && <span className="relative z-10">{children}</span>}
  </td>
);

export const DotHeaderBar: React.FC<{ className?: string; children: React.ReactNode }> = ({
  className = '',
  children,
}) => (
  <div className={`relative overflow-hidden text-slate-900 font-semibold ${className}`}>
    <DotPatternOverlay />
    <span className="relative z-10">{children}</span>
  </div>
);
