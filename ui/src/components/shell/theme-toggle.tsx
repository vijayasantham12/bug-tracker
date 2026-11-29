import { useTheme } from 'next-themes';
import { MoonIcon, SunIcon } from '@primer/octicons-react';
import { Button } from '@/components/ui/button';
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuLabel,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';
import { HeaderTip } from '@/components/shell/header-tooltip';
import { THEMES } from '@/components/shell/themes';

/** Light / Dark / System picker. */
export function ThemeToggle() {
	const { theme = 'system', resolvedTheme, setTheme } = useTheme();
	return (
		<DropdownMenu>
			<HeaderTip
				label="Theme"
				render={<DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label="Change theme" />} />}
			>
				{resolvedTheme === 'dark' ? <MoonIcon /> : <SunIcon />}
			</HeaderTip>
			<DropdownMenuContent align="end" className="w-40">
				<DropdownMenuGroup>
					<DropdownMenuLabel>Theme</DropdownMenuLabel>
					<DropdownMenuRadioGroup value={theme} onValueChange={(v: string) => setTheme(v)}>
						{THEMES.map((t) => (
							<DropdownMenuRadioItem key={t.value} value={t.value}>
								<t.icon />
								{t.label}
							</DropdownMenuRadioItem>
						))}
					</DropdownMenuRadioGroup>
				</DropdownMenuGroup>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
