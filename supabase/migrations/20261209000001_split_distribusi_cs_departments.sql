-- Memisahkan bagian Distribusi (Driver, Kenek, Koordinator Distribusi) dan CS (CS/Kebersihan)
-- yang sebelumnya tergabung dalam bagian "Staf" ke bagian masing-masing.
-- Idempoten: hanya memindahkan baris yang masih berstatus department = 'Staf'.

UPDATE public.employees
SET department = 'Distribusi'
WHERE department = 'Staf'
  AND position ~* '\m(distribusi|driver|sopir|supir|kenek|kurir)\M';

UPDATE public.employees
SET department = 'CS'
WHERE department = 'Staf'
  AND position ~* '\m(cs|cleaning|kebersihan)\M';
