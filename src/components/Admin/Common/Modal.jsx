import BaseModal from '../../common/BaseModal';

const Modal = ({
  isOpen,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'default',
  bodyClassName = '',
  disableClose = false,
}) => (
  <BaseModal
    isOpen={isOpen}
    onClose={onClose}
    title={title}
    description={description}
    footer={footer}
    size={size}
    bodyClassName={bodyClassName}
    disableClose={disableClose}
    layerClassName="admin-modal-layer"
  >
    {children}
  </BaseModal>
);

export default Modal;
