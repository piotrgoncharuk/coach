-- Как записывается вес упражнения: весь снаряд, одна гантель из пары, по сторонам.
-- Нужно, чтобы тоннаж на сервере (сводка недели для тренера) совпадал с приложением,
-- и чтобы тренер понимал, что «30 кг × 10» в тяге одной рукой — это на каждую руку.
alter table public.exercises
  add column load_mode text not null default 'total'
    check (load_mode in ('total', 'pair', 'side', 'pair_side')),
  add column reps_unit text not null default 'reps'
    check (reps_unit in ('reps', 'sec'));
