import { links, socialLinks } from '../lib/content';

const linkedIn = { id: 'linkedin', label: 'LinkedIn', href: links.linkedin, icon: 'ri-linkedin-box-line', tone: 'linkedin' };

type SocialLinksProps = {
  compact?: boolean;
  dark?: boolean;
  placement?: 'header' | 'footer';
};

export function SocialLinks({ compact = false, dark = false, placement = 'header' }: SocialLinksProps) {
  const items = placement === 'header'
    ? socialLinks.filter((item) => item.href && item.showInHeader)
    : [...socialLinks.filter((item) => item.href && item.showInFooter), linkedIn];

  return (
    <div className={compact ? 'social compact' : 'social'}>
      {items.map((item) => (
        <a
          key={item.id}
          href={item.href}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={item.label}
          className={`social-link ${item.tone} ${dark ? 'dark' : ''}`}
        >
          <i className={item.icon} aria-hidden="true" />
        </a>
      ))}
    </div>
  );
}
