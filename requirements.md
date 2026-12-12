# Exigences produit — Resource ID Clicker

## Objectif

Créer une application Android capable de recevoir un Resource ID, de rechercher l’élément correspondant dans la fenêtre active grâce à l’accessibilité Android et de déclencher son clic.

## Fonctionnalités

- Saisir, modifier et effacer un Resource ID Android complet.
- Vérifier si le service d’accessibilité de l’application est actif.
- Ouvrir directement les réglages Android d’accessibilité.
- Détecter puis cliquer l’élément correspondant à la demande de l’utilisateur.
- Proposer un mode automatique qui répète la recherche tant qu’il est actif.
- Afficher un état lisible : service actif/inactif, élément trouvé, introuvable ou erreur.
- Conserver un journal local des dernières actions et erreurs.
- Ne pas envoyer le contenu de l’écran ni le Resource ID à un serveur.
- Fournir une configuration Codemagic pour produire un APK debug et un APK release signé.

## Contraintes Android

- L’utilisateur doit activer manuellement le service dans les réglages Android.
- Le clic utilise exclusivement l’arbre d’accessibilité et `AccessibilityNodeInfo.ACTION_CLICK`.
- Les éléments invisibles ou désactivés ne sont pas cliqués.
- Le service tente aussi le clic sur un parent cliquable proche lorsque le nœud identifié n’est pas lui-même cliquable.

## Limites connues

- Les applications qui ne publient pas leurs Resource IDs dans l’arbre d’accessibilité ne peuvent pas être ciblées par cette méthode.
- La prévisualisation web ne peut pas exécuter le service Android natif ; la vérification finale doit être faite dans l’APK sur un appareil Android.
- Une clé de signature Android doit être ajoutée dans Codemagic avant le workflow release.
